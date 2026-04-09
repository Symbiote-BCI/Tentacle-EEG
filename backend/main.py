import atexit
import logging
import os
import signal
import sys
import threading
from pathlib import Path

if getattr(sys, "frozen", False):
    _log_path = Path.home() / "Tentacle_debug.log"
    logging.basicConfig(filename=str(_log_path), level=logging.WARNING,
                        format="%(asctime)s %(levelname)s %(message)s")
    try:
        _log_fh = open(str(_log_path), "a")
        sys.stdout = _log_fh
        sys.stderr = _log_fh
    except Exception:
        pass

import webview


def _get_resource(relative_path: str) -> str:
    try:
        base = sys._MEIPASS
    except AttributeError:
        base = os.path.abspath(".")
    return os.path.join(base, relative_path)


def _load_logo() -> str:
    for candidate in [Path("logo-inverted.svg"), Path(_get_resource("logo-inverted.svg"))]:
        if candidate.exists():
            with open(candidate, "r", encoding="utf-8") as f:
                return f'<div class="logo-wrapper">{f.read()}</div>'
    return '<svg viewBox="0 0 100 100" fill="none" stroke="#8B5CF6"><circle cx="50" cy="50" r="40"/></svg>'


_LOGO_SVG = _load_logo()

_LOADING_HTML = f"""<!DOCTYPE html>
<html>
<head>
<style>
  @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400&family=JetBrains+Mono:wght@300;400&display=swap');
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  body {{
    background: #0D0D0D; color: #fff;
    font-family: 'EB Garamond', serif;
    display: flex; flex-direction: column;
    justify-content: center; align-items: center;
    height: 100vh; overflow: hidden;
    user-select: none; cursor: wait;
  }}
  .logo-wrapper svg {{
    width: 120px; height: 120px;
    filter: drop-shadow(0 0 10px rgba(139,92,246,0.15));
    animation: breathe 3s infinite ease-in-out;
  }}
  .title {{ font-size: 22px; letter-spacing: 0.2em; opacity: 0.9; margin-top: 1.5rem; }}
  .track {{
    width: 280px; height: 2px; background: rgba(255,255,255,0.08);
    border-radius: 2px; overflow: hidden; margin-top: 1.5rem; position: relative;
  }}
  .bar {{
    position: absolute; top: 0; left: 0; height: 100%; width: 0%;
    background: #8B5CF6; box-shadow: 0 0 12px #8B5CF6; transition: width 0.25s ease-out;
  }}
  .status {{
    font-size: 10px; color: #555; letter-spacing: 0.12em;
    text-transform: uppercase; margin-top: 0.75rem; font-family: 'JetBrains Mono', monospace;
  }}
  @keyframes breathe {{
    0%, 100% {{ transform: scale(0.98); opacity: 0.85; }}
    50% {{ transform: scale(1.01); opacity: 1; filter: drop-shadow(0 0 20px rgba(139,92,246,0.3)); }}
  }}
</style>
</head>
<body>
  {_LOGO_SVG}
  <div class="title">SYMBIOTE BCI</div>
  <div class="track"><div class="bar" id="bar"></div></div>
  <div class="status" id="status">Starting…</div>
  <script>
    let p = 0;
    const msgs = ["Starting…", "Loading…", "Almost ready…"];
    let mi = 0;
    const bar = document.getElementById('bar');
    const st  = document.getElementById('status');
    setInterval(() => {{ if (mi < msgs.length) st.textContent = msgs[mi++]; }}, 900);
    setInterval(() => {{
      if (p < 92) {{ p += (92 - p) / 35; if (p < 0.1) p = 0.1; }}
      bar.style.width = p + '%';
    }}, 40);
  </script>
</body>
</html>"""


_server_ready = threading.Event()
_backend_module = None


def _cleanup() -> None:
    """Release hardware resources before process exits."""
    if _backend_module is None:
        return
    if _backend_module._serial_stop_event:
        _backend_module._serial_stop_event.set()
    if _backend_module._serial_board is not None:
        try:
            _backend_module._serial_board.stop_stream()
            _backend_module._serial_board.release_session()
        except Exception:
            pass
    if _backend_module._ble_disconnect_event:
        _backend_module._ble_disconnect_event.set()


def _signal_handler(sig, frame):
    _cleanup()
    sys.exit(0)


def _loader(window: webview.Window) -> None:
    global _backend_module
    import backend
    _backend_module = backend
    backend.bootstrap(_server_ready)
    _server_ready.wait(timeout=15)
    window.load_url("http://127.0.0.1:8000")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, _signal_handler)
    signal.signal(signal.SIGINT, _signal_handler)
    atexit.register(_cleanup)

    try:
        import AppKit
        icon_path = _get_resource("icon.icns")
        if not os.path.exists(icon_path):
            icon_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icon.icns")
        if os.path.exists(icon_path):
            image = AppKit.NSImage.alloc().initWithContentsOfFile_(icon_path)
            AppKit.NSApplication.sharedApplication().setApplicationIconImage_(image)
    except Exception:
        pass

    window = webview.create_window(
        "Tentacle",
        html=_LOADING_HTML,
        fullscreen=True,
        background_color="#0D0D0D",
    )
    threading.Thread(target=_loader, args=(window,), daemon=True).start()
    webview.start()
