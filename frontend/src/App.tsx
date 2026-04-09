import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Logo from "./logo-inverted.svg";
import BrainMap3D, { type BrainMapHandle } from "./BrainMap3D";
import { CHANNELS, ACTIVE_CHANNELS, TOTAL_CHANNELS, BUFFER_SIZE } from "./config/channels";
import { Toast, type ToastState } from "./components/Toast";
import { ModeSelector, type ConnMode } from "./components/ModeSelector";
import { BleScanModal, type BLEDevice } from "./components/BleScanModal";
import { SerialScanModal, type SerialPort } from "./components/SerialScanModal";
import { ChannelCard } from "./components/ChannelCard";
import { apiFetch, wsUrl } from "./api";

type ConnStatus = "idle" | "connecting" | "connected" | "error";

const fmt = (s: number) =>
  `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

export default function App() {
  const [connMode,    setConnMode]    = useState<ConnMode>("ble");
  const [connStatus,  setConnStatus]  = useState<ConnStatus>("idle");
  const [connDevice,  setConnDevice]  = useState<string | null>(null);
  const [showScan,    setShowScan]    = useState(false);
  const [isRecording, setRecording]   = useState(false);
  const [toasts,      setToasts]      = useState<ToastState[]>([]);
  const [expandedChs, setExpandedChs] = useState<Set<number>>(new Set());
  const [timeElapsed, setTime]        = useState(0);
  const [showSaveDialog, setShowSave] = useState(false);
  const [fileName,    setFileName]    = useState("");
  const [frozenSampleCount, setFrozenSampleCount] = useState(0);

  const toastId          = useRef(0);
  const brainRef         = useRef<BrainMapHandle>(null);
  const wsRef            = useRef<WebSocket | null>(null);
  const wsReconnectRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsMountedRef     = useRef(true);
  const timerRef         = useRef<number | null>(null);
  const startTimeRef     = useRef<number | null>(null);
  const brainFramesRef   = useRef<string[]>([]);
  const frameIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef   = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const [eegData, setEegData] = useState<number[][]>(
    () => Array.from({ length: TOTAL_CHANNELS }, () => new Array(BUFFER_SIZE).fill(0))
  );
  const recBufRef = useRef<number[][]>(Array.from({ length: TOTAL_CHANNELS }, () => []));

  const addToast = useCallback((message: string, type: ToastState["type"], subtitle?: string) => {
    const id = ++toastId.current;
    setToasts((p) => [...p, { id, message, type, subtitle }]);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((p) => p.filter((t) => t.id !== id)), []);

  const toggleChannel = useCallback((idx: number) => {
    setExpandedChs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  }, []);

  const openWs = useCallback(() => {
    if (!wsMountedRef.current) return;
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.onmessage = null;
      if (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close();
      }
    }

    const ws = new WebSocket(wsUrl("/ws"));
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      const vals = (ev.data as string)
        .split("|")[0]
        .split(",")
        .map((v: string) => parseFloat(v) || 0);
      setEegData((prev) => prev.map((ch, i) => {
        const next = [...ch, vals[i] ?? 0];
        if (next.length > BUFFER_SIZE) next.shift();
        return next;
      }));
      if (isRecordingRef.current)
        recBufRef.current = recBufRef.current.map((ch, i) => [...ch, vals[i] ?? 0]);
    };

    ws.onclose = () => {
      if (!wsMountedRef.current) return;
      wsReconnectRef.current = setTimeout(openWs, 1000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    wsMountedRef.current = true;
    openWs();
    return () => {
      wsMountedRef.current = false;
      if (wsReconnectRef.current) clearTimeout(wsReconnectRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [openWs]);

  useEffect(() => {
    if (!isRecording) return;
    startTimeRef.current = Date.now();
    const tick = () => {
      setTime(startTimeRef.current ? Math.floor((Date.now() - startTimeRef.current) / 1000) : 0);
      timerRef.current = requestAnimationFrame(tick);
    };
    timerRef.current = requestAnimationFrame(tick);
    return () => { if (timerRef.current) cancelAnimationFrame(timerRef.current); };
  }, [isRecording]);

  const toggleRec = () => {
    if (isRecording) {
      isRecordingRef.current = false;
      setRecording(false);
      if (timerRef.current) cancelAnimationFrame(timerRef.current);
      if (frameIntervalRef.current) { clearInterval(frameIntervalRef.current); frameIntervalRef.current = null; }
      setFrozenSampleCount(recBufRef.current[0].length);
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5);
      setFileName(`eeg-${ts}`);
      setShowSave(true);
    } else {
      recBufRef.current = Array.from({ length: TOTAL_CHANNELS }, () => []);
      brainFramesRef.current = [];
      setTime(0);
      setRecording(true);
      isRecordingRef.current = true;
      frameIntervalRef.current = setInterval(() => {
        const snap = brainRef.current?.captureSnapshot();
        if (snap) brainFramesRef.current.push(snap);
      }, 2000);
    }
  };

  const handleSave = async () => {
    const buf = recBufRef.current;
    if (buf[0].length === 0) { setShowSave(false); return; }
    const connectedIdxs = CHANNELS.filter((c) => c.connected).map((c) => c.index);
    const headers = CHANNELS.filter((c) => c.connected).map((c) => c.label).join(",");
    const maxLen  = Math.max(...connectedIdxs.map((i) => buf[i].length));
    const rows    = Array.from({ length: maxLen }, (_, row) =>
      connectedIdxs.map((i) => buf[i][row] ?? "").join(",")
    );
    try {
      const r = await apiFetch("/save-csv", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: `${fileName}.csv`, content: headers + "\n" + rows.join("\n") }),
      });
      const j = await r.json();
      addToast("Recording saved", "success", j.path?.split("/").pop());
      const frames = brainFramesRef.current;
      if (frames.length > 0) {
        try {
          await apiFetch("/save-brain-frames", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: fileName, frames }),
          });
          addToast(`${frames.length} brain frames saved`, "info");
        } catch { }
      }
    } catch { addToast("Save failed", "error"); }
    setShowSave(false);
  };

  const handleBleConnect = async (device: BLEDevice) => {
    setShowScan(false); setConnStatus("connecting");
    try {
      const r = await apiFetch("/ble-connect", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: device.address }),
      });
      const d = await r.json();
      if (d.success) {
        setConnStatus("connected"); setConnDevice(device.name);
        addToast(`Connected to ${device.name}`, "success", device.address);
      } else {
        setConnStatus("error"); addToast("Connection failed", "error", d.error);
        setTimeout(() => setConnStatus("idle"), 3000);
      }
    } catch {
      setConnStatus("error"); addToast("Connection failed", "error", "Backend unreachable");
      setTimeout(() => setConnStatus("idle"), 3000);
    }
  };

  const handleBleDisconnect = async () => {
    try {
      await apiFetch("/ble-disconnect", { method: "POST" });
      setConnStatus("idle"); setConnDevice(null);
      addToast("Disconnected", "info");
    } catch { addToast("Disconnect failed", "error"); }
  };

  const handleSerialConnect = async (p: SerialPort) => {
    setShowScan(false); setConnStatus("connecting");
    try {
      const r = await apiFetch("/serial-connect", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ port: p.port }),
      });
      const d = await r.json();
      if (d.success) {
        setConnStatus("connected"); setConnDevice(p.port);
        addToast(`Connected to ${p.port}`, "success", p.description);
      } else {
        setConnStatus("error"); addToast("Connection failed", "error", d.error);
        setTimeout(() => setConnStatus("idle"), 3000);
      }
    } catch {
      setConnStatus("error"); addToast("Connection failed", "error", "Backend unreachable");
      setTimeout(() => setConnStatus("idle"), 3000);
    }
  };

  const handleSerialDisconnect = async () => {
    try {
      await apiFetch("/serial-disconnect", { method: "POST" });
      setConnStatus("idle"); setConnDevice(null);
      addToast("Disconnected", "info");
    } catch { addToast("Disconnect failed", "error"); }
  };

  const handleDisconnect = () =>
    connMode === "ble" ? handleBleDisconnect() : handleSerialDisconnect();

  const channelActivity = useMemo<Record<number, number>>(() => {
    const entries: [number, number][] = ACTIVE_CHANNELS.map((ch) => {
      const arr = eegData[ch.index];
      if (arr.length < 10) return [ch.index, 0];
      const win = arr.slice(-128);
      const r   = Math.sqrt(win.reduce((s, v) => s + v * v, 0) / win.length);
      return [ch.index, r];
    });
    const maxRaw = Math.max(...entries.map(([, v]) => v), 1e-6);
    return Object.fromEntries(entries.map(([idx, v]) => [idx, Math.sqrt(v / maxRaw)]));
  }, [eegData]);

  const connColor = connStatus === "connected" ? "#34D399"
    : connStatus === "connecting" ? "#A78BFA"
    : connStatus === "error" ? "#F87171" : "#555";

  return (
    <div style={{ height:"100vh",width:"100vw",display:"flex",flexDirection:"column",background:"linear-gradient(160deg, #0A0812 0%, #0D0B18 50%, #0A0E14 100%)",color:"#fff",fontFamily:"'EB Garamond','JetBrains Mono',serif",overflow:"hidden",position:"relative",userSelect:"none" }}>

      <header style={{ display:"flex",alignItems:"center",padding:"12px 24px",borderBottom:"1px solid rgba(255,255,255,0.06)",gap:20,flexShrink:0 }}>
        <img src={Logo} alt="Symbiote" style={{ height:36,opacity:0.85,filter:"brightness(1.1)" }}/>
        <div style={{ flex:1,display:"flex",alignItems:"center",gap:8 }}>
          <span style={{ color:"rgba(255,255,255,0.25)",fontSize:11,letterSpacing:3,textTransform:"uppercase" }}>Tentacle</span>
          <span style={{ color:"rgba(255,255,255,0.1)",fontSize:10 }}>·</span>
          <span style={{ color:"rgba(255,255,255,0.2)",fontSize:10,letterSpacing:1 }}>EEG Monitor</span>
        </div>
        <div style={{ display:"flex",alignItems:"center",gap:6 }}>
          <div style={{ width:7,height:7,borderRadius:"50%",background:connColor,boxShadow:connStatus==="connected"?`0 0 8px ${connColor}`:"none",transition:"all .3s" }}/>
          <span style={{ color:"rgba(255,255,255,0.4)",fontSize:10 }}>
            {connStatus === "connected" ? connDevice : connStatus === "connecting" ? "Connecting…" : "No device"}
          </span>
        </div>
        {connStatus === "idle" && (
          <ModeSelector mode={connMode} onChange={(m) => { setConnMode(m); setConnDevice(null); }}/>
        )}
        {connStatus === "connected" ? (
          <button onClick={handleDisconnect}
            style={{ padding:"7px 14px",borderRadius:8,border:"1px solid rgba(248,113,113,0.3)",background:"rgba(248,113,113,0.08)",color:"#F87171",fontSize:11,cursor:"pointer",fontFamily:"monospace",letterSpacing:1 }}>
            ✕ Disconnect
          </button>
        ) : (
          <button onClick={() => connStatus !== "connecting" && setShowScan(true)} disabled={connStatus === "connecting"}
            style={{ padding:"7px 14px",borderRadius:8,border:`1px solid ${connColor}40`,background:`${connColor}10`,color:connColor,fontSize:11,cursor:"pointer",fontFamily:"monospace",letterSpacing:1 }}>
            {connStatus === "connecting" ? "⟳ Connecting" : connMode === "ble" ? "⚡ BLE Connect" : "⚡ Serial Connect"}
          </button>
        )}
        <button onClick={toggleRec}
          style={{ padding:"7px 14px",borderRadius:8,border:`1px solid ${isRecording ? "#F87171" : "rgba(255,255,255,0.1)"}`,background:isRecording ? "rgba(248,113,113,0.1)" : "rgba(255,255,255,0.04)",color:isRecording ? "#F87171" : "#888",fontSize:11,cursor:"pointer",fontFamily:"monospace",letterSpacing:1 }}>
          {isRecording ? `■ ${fmt(timeElapsed)}` : "● REC"}
        </button>
      </header>

      <div style={{ flex:1,display:"flex",overflow:"hidden" }}>
        <div style={{ width:320,flexShrink:0,overflowY:"auto",padding:"12px 12px 12px 16px",borderRight:"1px solid rgba(255,255,255,0.05)" }} className="scrollbar-thin">
          <div style={{ fontSize:10,color:"rgba(255,255,255,0.25)",textTransform:"uppercase",letterSpacing:2,marginBottom:10 }}>
            Channels ({ACTIVE_CHANNELS.length})
          </div>
          {ACTIVE_CHANNELS.map((ch) => (
            <ChannelCard key={ch.index} ch={ch} data={eegData[ch.index]}
              isExpanded={expandedChs.has(ch.index)} onClick={() => toggleChannel(ch.index)}/>
          ))}
        </div>

        <div style={{ flex:1,position:"relative",overflow:"hidden",background:"radial-gradient(ellipse at 50% 35%, rgba(20,10,50,0.9) 0%, rgba(5,4,14,1) 75%)" }}>
          <BrainMap3D ref={brainRef} channelActivity={channelActivity}/>
          <div style={{ position:"absolute",top:10,right:12,fontSize:9,color:"rgba(255,255,255,0.18)",letterSpacing:2,textTransform:"uppercase" }}>
            drag to rotate · scroll to zoom
          </div>
        </div>
      </div>

      {showScan && connMode === "ble"    && <BleScanModal    onClose={() => setShowScan(false)} onConnect={handleBleConnect}/>}
      {showScan && connMode === "serial" && <SerialScanModal onClose={() => setShowScan(false)} onConnect={handleSerialConnect}/>}

      {showSaveDialog && (
        <div style={{ position:"absolute",inset:0,background:"rgba(0,0,0,0.85)",backdropFilter:"blur(12px)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:50 }}>
          <div style={{ background:"#13111D",border:"1px solid rgba(255,255,255,0.1)",borderRadius:20,width:460,overflow:"hidden" }}>
            <div style={{ padding:"20px 24px",borderBottom:"1px solid rgba(255,255,255,0.08)",display:"flex",justifyContent:"space-between",alignItems:"center" }}>
              <span style={{ color:"#fff",fontSize:18,fontWeight:600 }}>Save Recording</span>
              <button onClick={() => setShowSave(false)} style={{ background:"rgba(255,255,255,0.05)",border:"none",borderRadius:"50%",width:32,height:32,color:"#888",cursor:"pointer" }}>✕</button>
            </div>
            <div style={{ padding:"20px 24px" }}>
              <div style={{ color:"#888",fontSize:12,marginBottom:16 }}>
                {frozenSampleCount.toLocaleString()} samples · {ACTIVE_CHANNELS.length} active channels · {fmt(timeElapsed)} duration
                {brainFramesRef.current.length > 0 && <> · {brainFramesRef.current.length} brain frames</>}
              </div>
              <label style={{ display:"block",color:"#fff",fontSize:12,fontWeight:600,marginBottom:8 }}>File name</label>
              <div style={{ position:"relative" }}>
                <input value={fileName} onChange={(e) => setFileName(e.target.value)}
                  style={{ width:"100%",padding:"10px 48px 10px 14px",borderRadius:10,border:"1px solid rgba(255,255,255,0.1)",background:"rgba(255,255,255,0.05)",color:"#fff",fontSize:13,fontFamily:"monospace",outline:"none",boxSizing:"border-box" }}
                  autoFocus/>
                <span style={{ position:"absolute",right:14,top:"50%",transform:"translateY(-50%)",color:"#555",fontSize:12,fontFamily:"monospace" }}>.csv</span>
              </div>
            </div>
            <div style={{ padding:"16px 24px",borderTop:"1px solid rgba(255,255,255,0.08)" }}>
              <button onClick={handleSave} style={{ width:"100%",padding:"12px 0",borderRadius:10,background:"#7C3AED",border:"none",color:"#fff",fontWeight:600,cursor:"pointer",fontSize:13 }}>
                Save CSV + Brain Frames
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",display:"flex",flexDirection:"column",gap:8,zIndex:100,pointerEvents:"none" }}>
        {toasts.map((t) => (
          <div key={t.id} style={{ pointerEvents:"auto" }}>
            <Toast {...t} onDismiss={() => dismissToast(t.id)}/>
          </div>
        ))}
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400;500;600;700&family=JetBrains+Mono:wght@300;400;600;700&display=swap');
        * { box-sizing: border-box; }
        .scrollbar-thin::-webkit-scrollbar { width: 4px; }
        .scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
        .scrollbar-thin::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 2px; }
        @keyframes toastIn { from { opacity:0; transform:translateY(10px) scale(.95); } to { opacity:1; transform:none; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        button { transition: opacity .15s, transform .1s; }
        button:active { transform: scale(0.97); }
      `}</style>
    </div>
  );
}
