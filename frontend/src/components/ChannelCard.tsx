import { memo, useMemo } from "react";
import { type ChannelMeta } from "../config/channels";
import { BANDS } from "../config/bands";
import { makeBandFilter, rms, svgPath } from "../dsp";

interface Props {
  ch: ChannelMeta;
  data: number[];
  isExpanded: boolean;
  onClick: () => void;
}

export const ChannelCard = memo(({ ch, data, isExpanded, onClick }: Props) => {
  const last = data.length > 0 ? data[data.length - 1] : 0;

  const peakAbs = useMemo(() => {
    if (data.length < 8) return 25;
    const sorted = [...data.map(Math.abs)].sort((a, b) => a - b);
    return Math.max(25, sorted[Math.floor(sorted.length * 0.99)]);
  }, [data]);

  const filteredBands = useMemo(() => {
    if (!isExpanded || data.length < 10) return null;
    return BANDS.map((b) => {
      const fn  = makeBandFilter(b.fLow, b.fHigh);
      const arr = data.map(fn);
      return { ...b, data: arr, rms: rms(arr) };
    });
  }, [data, isExpanded]);

  return (
    <div onClick={onClick} style={{ borderRadius:14,border:`1px solid ${isExpanded ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)"}`,background:isExpanded ? "rgba(255,255,255,0.04)" : "transparent",cursor:"pointer",overflow:"hidden",transition:"border-color .2s, background .2s",marginBottom:4 }}>
      <div style={{ display:"flex",alignItems:"center",height:56,padding:"0 16px",gap:12 }}>
        <div style={{ width:52,textAlign:"right",flexShrink:0 }}>
          <div style={{ color:ch.color,fontWeight:700,fontSize:15,fontFamily:"'JetBrains Mono',monospace" }}>{ch.label}</div>
          <div style={{ color:"rgba(255,255,255,0.3)",fontSize:9,textTransform:"uppercase",letterSpacing:1 }}>raw</div>
        </div>
        <div style={{ flex:1,height:"100%",position:"relative" }}>
          <svg width="100%" height="100%" viewBox="0 0 100 56" preserveAspectRatio="none">
            <line x1="0" y1="28" x2="100" y2="28" stroke="rgba(255,255,255,0.05)" strokeWidth="0.5"/>
            <path d={svgPath(data, 56, -peakAbs, peakAbs)} fill="none" stroke={ch.color} strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>
          </svg>
        </div>
        <div style={{ width:60,textAlign:"right",fontFamily:"monospace",fontSize:12,color:"rgba(255,255,255,0.7)",flexShrink:0 }}>
          {last.toFixed(0)}<span style={{ color:"rgba(255,255,255,0.3)",fontSize:10 }}>µV</span>
        </div>
      </div>

      {isExpanded && filteredBands && (
        <div style={{ borderTop:"1px solid rgba(255,255,255,0.06)",padding:"12px 16px 16px",background:"rgba(0,0,0,0.2)" }}>
          {filteredBands.map((band) => {
            const lMax   = Math.max(...band.data) || 1;
            const lMin   = Math.min(...band.data) || -1;
            const maxRms = filteredBands.reduce((m, b) => Math.max(m, b.rms), 0.1);
            return (
              <div key={band.id} style={{ display:"flex",alignItems:"center",gap:12,height:32,marginBottom:4 }}>
                <div style={{ width:72,textAlign:"right",flexShrink:0 }}>
                  <div style={{ color:"rgba(255,255,255,0.8)",fontSize:11,fontWeight:600 }}>{band.label}</div>
                  <div style={{ color:"rgba(255,255,255,0.3)",fontSize:9,fontFamily:"monospace" }}>{band.hz} Hz</div>
                </div>
                <div style={{ flex:1,height:"100%" }}>
                  <svg width="100%" height="100%" viewBox="0 0 100 32" preserveAspectRatio="none">
                    <path d={svgPath(band.data, 32, lMin, lMax)} fill="none" stroke={ch.color} strokeOpacity={0.55} strokeWidth="1" vectorEffect="non-scaling-stroke"/>
                  </svg>
                </div>
                <div style={{ width:80,flexShrink:0 }}>
                  <div style={{ height:4,background:"rgba(255,255,255,0.06)",borderRadius:2,overflow:"hidden" }}>
                    <div style={{ height:"100%",background:ch.color,borderRadius:2,width:`${Math.min(100,(band.rms/maxRms)*100)}%`,opacity:0.8,transition:"width .3s" }}/>
                  </div>
                  <div style={{ color:"rgba(255,255,255,0.4)",fontSize:9,fontFamily:"monospace",marginTop:2,textAlign:"right" }}>{band.rms.toFixed(1)}µV</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
