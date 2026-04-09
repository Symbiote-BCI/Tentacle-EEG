# Frontend

React + TypeScript + Vite app. Connects to the backend WebSocket and renders EEG signals and a 3D brain heatmap.

## Setup

```bash
npm install
```

## Development

```bash
npm run dev
```

The dev server proxies API calls to the backend at `http://127.0.0.1:8000`. Start the backend first.

## Production build

```bash
npm run build
```

Output goes to `dist/`. The backend serves this folder at `/`.

## Source layout

```
src/
  config/
    channels.ts     # Electrode definitions and 3D positions
    bands.ts        # EEG frequency band definitions
  components/
    Toast.tsx           # Notification toasts
    ModeSelector.tsx    # BLE / Serial toggle
    BleScanModal.tsx    # BLE device scan and connect dialog
    SerialScanModal.tsx # Serial port scan and connect dialog
    ChannelCard.tsx     # Per-channel waveform + band expansion
  dsp.ts          # Butterworth bandpass filter, RMS, SVG path helper
  App.tsx         # Main layout, state, API calls
  BrainMap3D.tsx  # WebGL 3D brain with thermal heatmap (Three.js)
  main.tsx        # Entry point
```
