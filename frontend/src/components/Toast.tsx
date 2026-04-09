import { memo, useEffect, useRef } from "react";

export interface ToastState {
  id: number;
  message: string;
  subtitle?: string;
  type: "success" | "error" | "info";
}

const TOAST_DURATION = 4000;
const TOAST_R        = 10;
const TOAST_CIRC     = 2 * Math.PI * TOAST_R;

interface ToastProps extends ToastState {
  onDismiss: () => void;
}

export const Toast = memo(({ message, subtitle, type, onDismiss }: ToastProps) => {
  const accent   = type === "success" ? "#34D399" : type === "error" ? "#F87171" : "#A78BFA";
  const paused   = useRef(false);
  const elapsed  = useRef(0);
  const lastTick = useRef(performance.now());
  const rafRef   = useRef<number | null>(null);
  const arcRef   = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const tick = (now: number) => {
      if (!paused.current) {
        elapsed.current += now - lastTick.current;
        const p = Math.max(0, 1 - elapsed.current / TOAST_DURATION);
        if (arcRef.current) {
          arcRef.current.setAttribute("stroke-dasharray", `${TOAST_CIRC * p} ${TOAST_CIRC}`);
        }
        if (p === 0) { onDismiss(); return; }
      }
      lastTick.current = now;
      rafRef.current   = requestAnimationFrame(tick);
    };
    lastTick.current = performance.now();
    rafRef.current   = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [onDismiss]);

  return (
    <div
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; lastTick.current = performance.now(); }}
      style={{ display:"flex",alignItems:"center",gap:12,padding:"12px 16px",borderRadius:14,border:`1px solid ${accent}40`,background:"#1A1A2E",minWidth:280,maxWidth:400,boxShadow:"0 8px 32px rgba(0,0,0,0.7)",animation:"toastIn .3s cubic-bezier(.23,1,.32,1)",cursor:"default" }}>
      <div style={{ position:"relative",width:32,height:32,flexShrink:0 }}>
        <svg width="32" height="32" style={{ position:"absolute",inset:0,transform:"rotate(-90deg)" }}>
          <circle cx="16" cy="16" r={TOAST_R} fill="none" stroke={`${accent}22`} strokeWidth="2"/>
          <circle ref={arcRef} cx="16" cy="16" r={TOAST_R} fill="none" stroke={accent} strokeWidth="2"
            strokeDasharray={`${TOAST_CIRC} ${TOAST_CIRC}`} strokeLinecap="round"/>
        </svg>
        <div style={{ position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",background:`${accent}18`,borderRadius:"50%" }}>
          <span style={{ color:accent,fontSize:14 }}>{type==="success"?"✓":type==="error"?"✕":"i"}</span>
        </div>
      </div>
      <div style={{ flex:1 }}>
        <div style={{ color:"#fff",fontWeight:600,fontSize:13 }}>{message}</div>
        {subtitle && <div style={{ color:"#888",fontSize:11,marginTop:2 }}>{subtitle}</div>}
      </div>
      <button onClick={onDismiss} style={{ background:"rgba(255,255,255,0.05)",border:"none",borderRadius:"50%",width:24,height:24,color:"#888",cursor:"pointer",flexShrink:0 }}>✕</button>
    </div>
  );
});
