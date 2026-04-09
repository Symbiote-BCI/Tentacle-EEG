# Backend

FastAPI server bridging EEG hardware (BLE or Serial) to the frontend via WebSocket.

## Requirements

- macOS 12+ (Monterey or later)
- Python 3.9–3.12
- BLE requires macOS Bluetooth permission granted on first run

## Setup

```bash
python3 -m venv env
source env/bin/activate
pip install -r requirements.txt
```

## Run (development)

```bash
source env/bin/activate
python main.py
```

## Build macOS app

Build the frontend first, then run PyInstaller from the repo root:

```bash
# 1. Build frontend
cd frontend && npm run build && cd ..

# 2. Build app bundle (onedir mode — fast launch, no extraction on startup)
cd backend
source env/bin/activate
cd ..
pyinstaller tentacle.spec
```

The `.app` bundle will be at `dist/Tentacle.app`. Distribute the entire
`dist/Tentacle/` folder or wrap it as a `.dmg`.

## Cross-macOS compatibility

The app targets macOS 12+ (set in `tentacle.spec` `LSMinimumSystemVersion`).
PyInstaller bundles are architecture-specific. To produce a universal binary
(Intel + Apple Silicon), build on each arch and combine with `lipo`, or use
a GitHub Actions matrix.

The `pyobjc` packages in `requirements.txt` are macOS-only. On any other OS
they are absent and the app won't run — this is intentional; the hardware
stack (BLE GATT, WebKit webview) is macOS-specific.

## Startup performance

`bootstrap()` uses `uvicorn.Server` and signals a `threading.Event` the
instant the server is ready to accept connections — no polling, no fixed
sleeps. The window navigates to the app the moment the event fires.

## Architecture

| File | Role |
|------|------|
| `main.py` | pywebview entry point, splash screen, triggers bootstrap |
| `backend.py` | FastAPI app, BLE + Serial pipelines, WebSocket broadcast |
| `.env` | Device secrets — not committed |

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Serves frontend |
| WS | `/ws` | EEG stream (comma-separated µV, `\|` impedance suffix) |
| POST | `/ble-scan` | Discover BLE devices |
| POST | `/ble-connect` | Connect BLE `{address}` |
| POST | `/ble-disconnect` | Disconnect BLE |
| POST | `/serial-scan` | List serial ports |
| POST | `/serial-connect` | Start serial stream `{port}` |
| POST | `/serial-disconnect` | Stop serial stream |
| POST | `/save-csv` | Save recording `{filename, content}` |
| POST | `/save-brain-frames` | Save PNG brain snapshots `{filename, frames[]}` |
| GET | `/channels` | Channel metadata + filter config |
