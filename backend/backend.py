from __future__ import annotations

import asyncio
import base64
import logging
import os
import socket
import struct
import sys
import threading
import time
from pathlib import Path
from typing import Optional

import numpy as np
import uvicorn
from bleak import BleakClient, BleakScanner
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from scipy.signal import butter, iirnotch, sosfilt, sosfilt_zi
import serial.tools.list_ports

log = logging.getLogger("tentacle")

load_dotenv()

BLE_TARGET_ADDRESS = os.getenv("BLE_TARGET_ADDRESS", "")
BLE_DATA_CHAR_UUID = os.getenv("BLE_DATA_CHAR_UUID", "d458a841-67e7-4355-8595-beeb1d452122")

TOTAL_CHANNELS       = 20
PACKET_HEADER        = 0xAA
PACKET_FOOTER        = 0x55
EXPECTED_PACKET_SIZE = 84
VREF                 = 2.5
GAIN                 = 8
MAX_ADC              = 2 ** 31

BLE_FS         = 100
BLE_HP_CUTOFF  = 0.5
BLE_LP_CUTOFF  = 40.0
BLE_FILT_ORDER = 4
BLE_NOTCH_FREQ = 50.0
BLE_NOTCH_Q    = 15.0

SERIAL_EXG_CHANNELS  = 8
SERIAL_FS            = 250
SERIAL_EXG_ROW_START = 1
SERIAL_EXG_ROW_END   = 9
SERIAL_HP_CUTOFF     = 5.0
SERIAL_LP_CUTOFF     = 50.0
SERIAL_FILT_ORDER    = 4
SERIAL_NOTCH_FREQ    = 50.0
SERIAL_NOTCH_Q       = 30.0

IMPEDANCE_WINDOW_BLE    = BLE_FS
IMPEDANCE_WINDOW_SERIAL = SERIAL_FS

RECORDINGS_DIR = Path.home() / "Medusa_Recordings"
RECORDINGS_DIR.mkdir(exist_ok=True)

_PORT = 8000


def _find_frontend() -> Path:
    if getattr(sys, "frozen", False):
        # PyInstaller onedir/BUNDLE: _MEIPASS is the _internal dir inside the .app
        base = Path(sys._MEIPASS)
    else:
        base = Path(__file__).resolve().parent.parent
    return base / "frontend" / "dist"


def _build_sos(hp: float, lp: float, order: int, fs: float, notch_freq: float, notch_q: float) -> np.ndarray:
    nyq       = fs / 2
    sos_bp    = butter(order, [hp / nyq, lp / nyq], btype="band", output="sos")
    b_n, a_n  = iirnotch(notch_freq / nyq, notch_q)
    sos_notch = np.array([[b_n[0], b_n[1], b_n[2], a_n[0], a_n[1], a_n[2]]])
    return np.vstack([sos_bp, sos_notch])


_sos_ble    = _build_sos(BLE_HP_CUTOFF, BLE_LP_CUTOFF, BLE_FILT_ORDER, BLE_FS, BLE_NOTCH_FREQ, BLE_NOTCH_Q)
_sos_serial = _build_sos(SERIAL_HP_CUTOFF, SERIAL_LP_CUTOFF, SERIAL_FILT_ORDER, SERIAL_FS, SERIAL_NOTCH_FREQ, SERIAL_NOTCH_Q)

_ble_filter_zi:    list[Optional[np.ndarray]] = [None] * TOTAL_CHANNELS
_serial_filter_zi: list[Optional[np.ndarray]] = [None] * SERIAL_EXG_CHANNELS

_ble_impedance_buf:    list[list[float]] = [[] for _ in range(TOTAL_CHANNELS)]
_serial_impedance_buf: list[list[float]] = [[] for _ in range(SERIAL_EXG_CHANNELS)]

_msg_queues: list[asyncio.Queue] = []
_msg_queues_lock = threading.Lock()


_ble_thread:           Optional[threading.Thread] = None
_ble_client:           Optional[BleakClient]      = None
_ble_disconnect_event: Optional[asyncio.Event]    = None
_ble_debug_counter = 0

_serial_thread:       Optional[threading.Thread] = None
_serial_stop_event:   Optional[threading.Event]  = None
_serial_board                                    = None
_serial_debug_counter = 0


def _raw_to_microvolts(raw: int) -> float:
    return (raw / MAX_ADC) * (VREF / GAIN) * 1e6


def _apply_filter(sos: np.ndarray, zi_store: list, ch_idx: int, uv: float) -> float:
    if zi_store[ch_idx] is None:
        zi_store[ch_idx] = sosfilt_zi(sos) * uv
    out, zi_store[ch_idx] = sosfilt(sos, [uv], zi=zi_store[ch_idx])
    return float(out[0])


def _update_impedance(buf: list[list[float]], ch_idx: int, val: float, window: int) -> None:
    buf[ch_idx].append(val)
    if len(buf[ch_idx]) > window:
        buf[ch_idx] = buf[ch_idx][-window:]


def _impedance_rms(buf: list[list[float]], n_channels: int, window: int) -> list[float]:
    result = []
    for i in range(n_channels):
        b = buf[i]
        if len(b) > 10:
            result.append(float(np.sqrt(np.mean(np.array(b[-window:]) ** 2))))
        else:
            result.append(0.0)
    return result


_broadcast_total_counter = 0


def _broadcast_threadsafe(msg: str) -> None:
    """Put msg into every connected client's queue (thread-safe)."""
    global _broadcast_total_counter
    _broadcast_total_counter += 1

    with _msg_queues_lock:
        n = len(_msg_queues)
        if n == 0:
            return
        for q in _msg_queues:
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                pass


async def _ble_notify(sender, data: bytearray) -> None:
    global _ble_debug_counter

    if len(data) != EXPECTED_PACKET_SIZE:
        return
    if data[0] != PACKET_HEADER or data[82] != PACKET_FOOTER:
        return
    try:
        raw_channels = struct.unpack("<20i", data[2:82])
    except struct.error:
        return

    filtered: list[float] = []
    for ch_idx, raw in enumerate(raw_channels):
        try:
            val = _apply_filter(_sos_ble, _ble_filter_zi, ch_idx, _raw_to_microvolts(raw))
            filtered.append(val)
            _update_impedance(_ble_impedance_buf, ch_idx, val, IMPEDANCE_WINDOW_BLE)
        except Exception:
            filtered.append(0.0)

    _ble_debug_counter += 1
    msg = ",".join(f"{v:.3f}" for v in filtered)
    if _ble_debug_counter % (BLE_FS // 5) == 0:
        imp = _impedance_rms(_ble_impedance_buf, TOTAL_CHANNELS, IMPEDANCE_WINDOW_BLE)
        msg += "|" + ",".join(f"{v:.1f}" for v in imp)

    _broadcast_threadsafe(msg)


async def _ble_run(address: str, max_retries: int = 5) -> None:
    global _ble_client, _ble_disconnect_event
    _ble_disconnect_event = asyncio.Event()
    attempt = 0
    while attempt < max_retries:
        if _ble_disconnect_event.is_set():
            break
        try:
            async with BleakClient(address, timeout=20.0) as client:
                _ble_client = client
                if not client.is_connected:
                    raise RuntimeError("Not connected after open")
                await client.start_notify(BLE_DATA_CHAR_UUID, _ble_notify)
                while client.is_connected and not _ble_disconnect_event.is_set():
                    await asyncio.sleep(0.5)
                if _ble_disconnect_event.is_set():
                    break
        except Exception as exc:
            log.error("[BLE] Error: %s", exc)
        finally:
            _ble_client = None
        attempt += 1
        await asyncio.sleep(3)


def _serial_run(port: str, stop_event: threading.Event) -> None:
    global _serial_board, _serial_debug_counter

    try:
        if getattr(sys, "frozen", False):
            import ctypes as _ct
            _bf_dir = os.path.join(sys._MEIPASS, "brainflow", "lib")
            if os.path.isdir(_bf_dir):
                os.environ["LD_LIBRARY_PATH"] = _bf_dir + os.pathsep + os.environ.get("LD_LIBRARY_PATH", "")
                _bc = os.path.join(_bf_dir, "libBoardController.dylib")
                if os.path.isfile(_bc):
                    _ct.cdll.LoadLibrary(_bc)

        from brainflow.board_shim import BoardIds, BoardShim, BrainFlowInputParams

        BoardShim.disable_board_logger()
        params = BrainFlowInputParams()
        params.serial_port = port

        board = BoardShim(BoardIds.CYTON_BOARD, params)
        board.prepare_session()
        board.start_stream()
        _serial_board = board

        while not stop_event.is_set():
            time.sleep(0.04)
            try:
                data = board.get_board_data()
            except Exception as exc:
                log.error("[Serial] get_board_data error: %s", exc)
                break

            if data.shape[1] == 0:
                continue

            for s in range(data.shape[1]):
                raw_uv = [float(data[ch, s]) for ch in range(SERIAL_EXG_ROW_START, SERIAL_EXG_ROW_END)]
                filtered: list[float] = []
                for ch_idx, uv in enumerate(raw_uv):
                    try:
                        val = _apply_filter(_sos_serial, _serial_filter_zi, ch_idx, uv)
                        filtered.append(val)
                        _update_impedance(_serial_impedance_buf, ch_idx, val, IMPEDANCE_WINDOW_SERIAL)
                    except Exception:
                        filtered.append(0.0)

                _serial_debug_counter += 1
                padded = filtered + [0.0] * 12
                msg = ",".join(f"{v:.3f}" for v in padded)
                if _serial_debug_counter % (SERIAL_FS // 5) == 0:
                    imp = _impedance_rms(_serial_impedance_buf, SERIAL_EXG_CHANNELS, IMPEDANCE_WINDOW_SERIAL)
                    msg += "|" + ",".join(f"{v:.1f}" for v in (imp + [0.0] * 12))

                _broadcast_threadsafe(msg)

    except ImportError as exc:
        log.error("[Serial] brainflow import FAILED: %s", exc, exc_info=True)
    except Exception as exc:
        log.error("[Serial] Fatal error: %s", exc, exc_info=True)
    finally:
        if _serial_board is not None:
            try:
                _serial_board.stop_stream()
                _serial_board.release_session()
            except Exception:
                pass
            _serial_board = None


_frontend_dist = _find_frontend()

app = FastAPI(title="Tentacle EEG")

if _frontend_dist.exists():
    app.mount("/assets", StaticFiles(directory=_frontend_dist / "assets"), name="assets")
else:
    log.warning("Frontend dist not found at: %s", _frontend_dist)


@app.get("/")
async def serve_root():
    idx = _frontend_dist / "index.html"
    if idx.exists():
        return FileResponse(idx)
    return HTMLResponse(
        "<body style='background:#0D0D0D;color:#fff;font-family:sans-serif;padding:2rem'>"
        "<h1>Backend running – frontend not built</h1>"
        f"<p>Expected: <code>{_frontend_dist}</code></p>"
        "<p>Run <code>cd frontend && npm run build</code></p></body>"
    )


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    q: asyncio.Queue = asyncio.Queue(maxsize=2000)
    with _msg_queues_lock:
        _msg_queues.append(q)
    try:
        while True:
            msg = await q.get()
            await ws.send_text(msg)
    except Exception:
        pass
    finally:
        with _msg_queues_lock:
            try:
                _msg_queues.remove(q)
            except ValueError:
                pass


@app.post("/ble-scan")
async def ble_scan():
    try:
        found = await BleakScanner.discover(timeout=5.0)
        devices = sorted(
            [{"name": d.name, "address": d.address} for d in found if d.name],
            key=lambda d: (0 if "Symbiote" in d["name"] else 1, d["name"]),
        )
        return JSONResponse({"devices": devices})
    except Exception as exc:
        return JSONResponse({"error": str(exc), "devices": []}, status_code=500)


@app.post("/ble-connect")
async def ble_connect(request: Request):
    global _ble_thread, _ble_disconnect_event
    body    = await request.json()
    address = body.get("address", "").strip()
    if not address:
        return JSONResponse({"error": "address required"}, status_code=400)

    if _ble_disconnect_event:
        _ble_disconnect_event.set()

    for i in range(TOTAL_CHANNELS):
        _ble_filter_zi[i]     = None
        _ble_impedance_buf[i] = []

    _ble_thread = threading.Thread(
        target=lambda: asyncio.run(_ble_run(address)),
        daemon=True,
    )
    _ble_thread.start()
    return JSONResponse({"success": True, "address": address})


@app.post("/ble-disconnect")
async def ble_disconnect():
    global _ble_disconnect_event
    if _ble_disconnect_event:
        _ble_disconnect_event.set()
    return JSONResponse({"success": True})


@app.post("/serial-scan")
async def serial_scan():
    try:
        ports  = serial.tools.list_ports.comports()
        result = []
        for p in sorted(ports, key=lambda x: x.device):
            desc   = (p.description or "").lower()
            is_eeg = any(kw in desc for kw in ["usb serial", "ftdi", "usbserial", "uart", "cp210"])
            result.append({"port": p.device, "description": p.description or p.device, "likely_eeg": is_eeg})
        return JSONResponse({"ports": result})
    except Exception as exc:
        return JSONResponse({"error": str(exc), "ports": []}, status_code=500)


@app.post("/serial-connect")
async def serial_connect(request: Request):
    global _serial_thread, _serial_stop_event
    body = await request.json()
    port = body.get("port", "").strip()
    if not port:
        return JSONResponse({"error": "port required"}, status_code=400)

    if _serial_stop_event:
        _serial_stop_event.set()
    if _serial_thread and _serial_thread.is_alive():
        _serial_thread.join(timeout=5)

    for i in range(SERIAL_EXG_CHANNELS):
        _serial_filter_zi[i]     = None
        _serial_impedance_buf[i] = []

    _serial_stop_event = threading.Event()
    _serial_thread     = threading.Thread(
        target=_serial_run,
        args=(port, _serial_stop_event),
        daemon=True,
    )
    _serial_thread.start()
    return JSONResponse({"success": True, "port": port})


@app.post("/serial-disconnect")
async def serial_disconnect():
    global _serial_stop_event
    if _serial_stop_event:
        _serial_stop_event.set()
    return JSONResponse({"success": True})


@app.post("/save-csv")
async def save_csv(request: Request):
    body    = await request.json()
    fname   = body.get("filename", "recording.csv")
    content = body.get("content", "")
    out     = RECORDINGS_DIR / fname
    try:
        out.write_text(content, encoding="utf-8")
        return JSONResponse({"success": True, "path": str(out)})
    except Exception as exc:
        return JSONResponse({"success": False, "error": str(exc)}, status_code=500)


@app.post("/save-brain-frames")
async def save_brain_frames(request: Request):
    body   = await request.json()
    fname  = body.get("filename", "recording")
    frames = body.get("frames", [])
    if not frames:
        return JSONResponse({"success": False, "error": "No frames"})

    frames_dir = RECORDINGS_DIR / f"{fname}_brain"
    frames_dir.mkdir(exist_ok=True)
    saved = 0
    for i, frame_data in enumerate(frames):
        try:
            if frame_data.startswith("data:image/png;base64,"):
                png_bytes = base64.b64decode(frame_data.split(",", 1)[1])
                (frames_dir / f"frame_{i:04d}.png").write_bytes(png_bytes)
                saved += 1
        except Exception:
            pass
    return JSONResponse({"success": True, "path": str(frames_dir), "count": saved})


CHANNEL_MAP = [
    (0,  "Oz",  True,  "mid",    0.00, -1.00,  0.02),
    (1,  "O2",  True,  "right",  0.31, -0.95,  0.05),
    (2,  "O1",  True,  "left",  -0.31, -0.95,  0.05),
    (3,  "POz", True,  "mid",    0.00, -0.81,  0.59),
    (4,  "Cp2", False,  "right",  0.35, -0.35,  0.87),
    (7,  "Pz",  False,  "mid",    0.00, -0.59,  0.81),
    (6,  "PO4", False,  "right",  0.40, -0.77,  0.50),
    (5,  "C4",  False,  "right",  0.71,  0.00,  0.71),
    (8,  "NC",  False, None,     0.00,  0.00,  0.00),
    (9,  "NC",  False, None,     0.00,  0.00,  0.00),
    (10, "P4",  False,  "right",  0.55, -0.55,  0.63),
    (11, "C3",  False,  "left",  -0.71,  0.00,  0.71),
    (12, "PO3", False,  "left",  -0.40, -0.77,  0.50),
    (13, "Cp1", False,  "left",  -0.35, -0.35,  0.87),
    (14, "P3",  False,  "left",  -0.55, -0.55,  0.63),
    (15, "Cz",  False,  "mid",    0.00,  0.00,  1.00),
    (16, "NC",  False, None,     0.00,  0.00,  0.00),
    (17, "NC",  False, None,     0.00,  0.00,  0.00),
    (18, "NC",  False, None,     0.00,  0.00,  0.00),
    (19, "NC",  False, None,     0.00,  0.00,  0.00),
]


@app.get("/channels")
async def get_channels():
    return JSONResponse({
        "channels": [
            {"index": idx, "label": label, "connected": connected, "hemisphere": hemi,
             "pos3d": {"x": x, "y": y, "z": z}}
            for idx, label, connected, hemi, x, y, z in CHANNEL_MAP
        ],
        "fs": BLE_FS,
        "filter": {"type": "butterworth_bandpass", "order": BLE_FILT_ORDER,
                   "highpass_hz": BLE_HP_CUTOFF, "lowpass_hz": BLE_LP_CUTOFF},
    })


@app.get("/{filename:path}")
async def serve_static_file(filename: str):
    file_path = _frontend_dist / filename
    if file_path.exists() and file_path.is_file():
        media = "model/gltf-binary" if filename.endswith(".glb") else None
        return FileResponse(file_path, media_type=media)
    idx = _frontend_dist / "index.html"
    if idx.exists():
        return FileResponse(idx)
    return HTMLResponse("Not found", status_code=404)


def _wait_for_port(port: int, timeout: float = 15.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.05):
                return True
        except (OSError, ConnectionRefusedError):
            time.sleep(0.02)
    return False


def bootstrap(ready_event: Optional[threading.Event] = None) -> None:

    def _run() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        uvicorn.run(app, host="127.0.0.1", port=_PORT, log_level="warning")

    threading.Thread(target=_run, daemon=True).start()

    if ready_event is not None:
        def _signal() -> None:
            if _wait_for_port(_PORT):
                ready_event.set()
        threading.Thread(target=_signal, daemon=True).start()
