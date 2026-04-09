# -*- mode: python ; coding: utf-8 -*-
# Build: pyinstaller tentacle.spec  (from repo root, with backend venv active)
# Output: dist/Tentacle.app

from pathlib import Path

ROOT    = Path(SPECPATH)
BACKEND = ROOT / "backend"
FRONT   = ROOT / "frontend" / "dist"
VENV_SP = BACKEND / "env" / "lib" / "python3.9" / "site-packages"

block_cipher = None

a = Analysis(
    [str(BACKEND / "main.py")],
    pathex=[str(BACKEND)],
    binaries=[],
    datas=[
        # destination path must match what _find_frontend() builds:
        # sys._MEIPASS / "frontend" / "dist"
        (str(FRONT),                         "frontend/dist"),
        (str(ROOT / "icon.icns"),            "."),
        (str(BACKEND / "logo-inverted.svg"), "."),
        # brainflow native libs (.dylib) — required for serial/Cyton
        (str(VENV_SP / "brainflow" / "lib"), "brainflow/lib"),
    ],
    hiddenimports=[
        # uvicorn
        "uvicorn.logging",
        "uvicorn.loops",
        "uvicorn.loops.auto",
        "uvicorn.protocols",
        "uvicorn.protocols.http",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.websockets",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.protocols.websockets.websockets_impl",
        "uvicorn.lifespan",
        "uvicorn.lifespan.on",
        # websockets (used by uvicorn's WS implementation)
        "websockets",
        "websockets.legacy",
        "websockets.legacy.server",
        "websockets.connection",
        "websockets.frames",
        "websockets.streams",
        # fastapi / starlette
        "fastapi",
        "starlette",
        "starlette.routing",
        "starlette.middleware",
        "starlette.staticfiles",
        "starlette.responses",
        "starlette.websockets",
        # anyio
        "anyio",
        "anyio._backends._asyncio",
        # bleak
        "bleak",
        "bleak.backends.corebluetooth",
        "bleak.backends.corebluetooth.scanner",
        "bleak.backends.corebluetooth.client",
        # scipy / numpy
        "scipy.signal",
        "scipy.signal._upfirdn_apply",
        "scipy.special._ufuncs_cython",
        "numpy",
        # serial
        "serial",
        "serial.tools",
        "serial.tools.list_ports",
        "serial.tools.list_ports_posix",
        # brainflow (serial/Cyton path)
        "brainflow",
        "brainflow.board_shim",
        "brainflow.data_filter",
        "brainflow.ml_model",
        "brainflow.exit_codes",
        "brainflow.utils",
        # misc
        "dotenv",
        "webview",
        "webview.platforms.cocoa",
        "AppKit",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "IPython",
        "jupyter",
        "PIL",
        "cv2",
        "torch",
        "tensorflow",
        "sklearn",
        "pandas",
        "pytest",
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="Tentacle",
    debug=False,
    bootloader_ignore_signals=False,
    strip=True,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=True,
    upx=False,
    upx_exclude=[],
    name="Tentacle",
)

app = BUNDLE(
    coll,
    name="Tentacle.app",
    icon=str(ROOT / "icon.icns"),
    bundle_identifier="com.symbiote.tentacle",
    info_plist={
        "NSPrincipalClass":                       "NSApplication",
        "NSAppleScriptEnabled":                   False,
        "NSBluetoothAlwaysUsageDescription":      "Required to connect to the EEG headset.",
        "NSBluetoothPeripheralUsageDescription":  "Required to connect to the EEG headset.",
        "CFBundleShortVersionString":             "1.0.0",
        "CFBundleVersion":                        "1",
        "LSMinimumSystemVersion":                 "12.0",
        "NSHighResolutionCapable":                True,
    },
)
