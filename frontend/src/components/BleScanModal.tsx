import { memo, useState, useEffect } from "react";
import { apiFetch } from "../api";

export interface BLEDevice {
  name: string;
  address: string;
}

interface Props {
  onClose: () => void;
  onConnect: (device: BLEDevice) => void;
}

export const BleScanModal = memo(({ onClose, onConnect }: Props) => {
  const [scanning, setScanning] = useState(false);
  const [devices,  setDevices]  = useState<BLEDevice[]>([]);
  const [error,    setError]    = useState<string | null>(null);

  const scan = async () => {
    setScanning(true); setDevices([]); setError(null);
    try {
      const r = await apiFetch("/ble-scan", { method: "POST" });
      const d = await r.json();
      if (d.devices) setDevices(d.devices);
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
          <span style={{ color:"#fff",fontSize:18,fontWeight:600 }}>Scan for BLE Devices</span>
          <button onClick={onClose} style={{ background:"rgba(255,255,255,0.05)",border:"none",borderRadius:"50%",width:32,height:32,color:"#888",cursor:"pointer",fontSize:16 }}>✕</button>
        </div>
        <div style={{ padding:"20px 24px",minHeight:160 }}>
          {scanning && (
            <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:12,padding:"20px 0" }}>
              <div style={{ width:32,height:32,borderRadius:"50%",border:"2px solid #A78BFA",borderTopColor:"transparent",animation:"spin 0.8s linear infinite" }}/>
              <span style={{ color:"#888",fontSize:13 }}>Scanning BLE…</span>
            </div>
          )}
          {!scanning && error   && <div style={{ color:"#F87171",fontSize:13 }}>{error}</div>}
          {!scanning && !error && devices.length === 0 && <div style={{ color:"#888",fontSize:13 }}>No devices found.</div>}
          {!scanning && devices.map((d) => (
            <button key={d.address} onClick={() => onConnect(d)}
              style={{ width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",borderRadius:10,background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.07)",cursor:"pointer",marginBottom:8 }}>
              <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                <div style={{ width:8,height:8,borderRadius:"50%",background:"#34D399",boxShadow:"0 0 6px #34D399" }}/>
                <span style={{ color:"#fff",fontWeight:500 }}>{d.name}</span>
              </div>
              <span style={{ color:"#666",fontFamily:"monospace",fontSize:11 }}>{d.address}</span>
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
