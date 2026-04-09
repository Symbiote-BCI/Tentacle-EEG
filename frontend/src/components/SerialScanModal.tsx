import { memo, useState, useEffect } from "react";
import { apiFetch } from "../api";

export interface SerialPort {
  port: string;
  description: string;
  likely_eeg: boolean;
}

interface Props {
  onClose: () => void;
  onConnect: (p: SerialPort) => void;
}

export const SerialScanModal = memo(({ onClose, onConnect }: Props) => {
  const [scanning, setScanning] = useState(false);
  const [ports,    setPorts]    = useState<SerialPort[]>([]);
  const [error,    setError]    = useState<string | null>(null);

  const scan = async () => {
    setScanning(true); setPorts([]); setError(null);
    try {
      const r = await apiFetch("/serial-scan", { method: "POST" });
      const d = await r.json();
      if (d.ports) setPorts(d.ports);
      else setError(d.error || "Scan failed");
    } catch {
      setError("Cannot reach backend");
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => { scan(); }, []);

  return (
    <div style={{ position:"absolute",inset:0,background:"rgba(0,0,0,0.85)",backdropFilter:"blur(12px)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:50 }}>
      <div style={{ background:"#13111D",border:"1px solid rgba(255,255,255,0.1)",borderRadius:20,width:480,maxWidth:"90vw",overflow:"hidden" }}>
        <div style={{ padding:"20px 24px",borderBottom:"1px solid rgba(255,255,255,0.08)",display:"flex",alignItems:"center",justifyContent:"space-between" }}>
          <span style={{ color:"#fff",fontSize:18,fontWeight:600 }}>Select Serial Port</span>
          <button onClick={onClose} style={{ background:"rgba(255,255,255,0.05)",border:"none",borderRadius:"50%",width:32,height:32,color:"#888",cursor:"pointer",fontSize:16 }}>✕</button>
        </div>
        <div style={{ padding:"20px 24px",minHeight:160 }}>
          {scanning && (
            <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:12,padding:"20px 0" }}>
              <div style={{ width:32,height:32,borderRadius:"50%",border:"2px solid #A78BFA",borderTopColor:"transparent",animation:"spin 0.8s linear infinite" }}/>
              <span style={{ color:"#888",fontSize:13 }}>Scanning ports…</span>
            </div>
          )}
          {!scanning && error   && <div style={{ color:"#F87171",fontSize:13 }}>{error}</div>}
          {!scanning && !error && ports.length === 0 && (
            <div style={{ color:"#888",fontSize:13 }}>No serial ports found. Check the device connection.</div>
          )}
          {!scanning && ports.map((p) => (
            <button key={p.port} onClick={() => onConnect(p)}
              style={{ width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",borderRadius:10,background:"rgba(255,255,255,0.04)",border:`1px solid ${p.likely_eeg ? "rgba(167,139,250,0.2)" : "rgba(255,255,255,0.07)"}`,cursor:"pointer",marginBottom:8 }}>
              <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                <div style={{ width:8,height:8,borderRadius:"50%",background:p.likely_eeg ? "#A78BFA" : "#555",boxShadow:p.likely_eeg ? "0 0 6px #A78BFA" : "none" }}/>
                <div style={{ textAlign:"left" }}>
                  <div style={{ color:"#fff",fontWeight:500,fontFamily:"monospace",fontSize:13 }}>{p.port}</div>
                  <div style={{ color:"#666",fontSize:11,marginTop:1 }}>{p.description}</div>
                </div>
              </div>
              {p.likely_eeg && (
                <span style={{ color:"#A78BFA",fontSize:9,fontFamily:"monospace",letterSpacing:1,border:"1px solid rgba(167,139,250,0.3)",borderRadius:4,padding:"2px 6px" }}>
                  EEG
                </span>
              )}
            </button>
          ))}
        </div>
        <div style={{ padding:"16px 24px",borderTop:"1px solid rgba(255,255,255,0.08)" }}>
          <button onClick={scan} disabled={scanning}
            style={{ width:"100%",padding:"12px 0",borderRadius:10,background:"#7C3AED",border:"none",color:"#fff",fontWeight:600,cursor:"pointer",opacity:scanning ? 0.5 : 1 }}>
            {scanning ? "Scanning…" : "Scan Again"}
          </button>
        </div>
      </div>
    </div>
  );
});
