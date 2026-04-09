import { memo } from "react";

export type ConnMode = "ble" | "serial";

interface Props {
  mode: ConnMode;
  onChange: (m: ConnMode) => void;
}

export const ModeSelector = memo(({ mode, onChange }: Props) => (
  <div style={{ display:"flex",gap:2,background:"rgba(255,255,255,0.04)",borderRadius:8,padding:2,border:"1px solid rgba(255,255,255,0.06)" }}>
    {(["ble", "serial"] as ConnMode[]).map((m) => (
      <button key={m} onClick={() => onChange(m)} style={{
        padding:"4px 10px",borderRadius:6,border:"none",
        background: mode === m ? "rgba(124,58,237,0.3)" : "transparent",
        color:      mode === m ? "#A78BFA" : "rgba(255,255,255,0.3)",
        fontSize:10,fontFamily:"monospace",letterSpacing:1,cursor:"pointer",
        textTransform:"uppercase",transition:"all .2s",
      }}>
        {m === "ble" ? "BLE" : "Serial"}
      </button>
    ))}
  </div>
));
