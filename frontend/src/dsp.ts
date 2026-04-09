const FS = 250;

function butterCoeffs(fLow: number, fHigh: number): [number, number, number, number, number][] {
  const w1 = 2 * Math.PI * fLow  / FS;
  const w2 = 2 * Math.PI * fHigh / FS;
  const f1 = Math.tan(w1 / 2);
  const f2 = Math.tan(w2 / 2);
  const sections: [number, number, number, number, number][] = [];
  const Qs = [0.5411961, 1.3065630];
  for (const Q of Qs) {
    const bw    = f2 - f1;
    const wc    = Math.sqrt(f1 * f2);
    const k     = bw / (Q * wc);
    const denom = 1 + k + wc * wc;
    const b0    =  k / denom;
    const b2    = -k / denom;
    const a1    = (2 * (wc * wc - 1)) / denom;
    const a2    = (1 - k + wc * wc)   / denom;
    sections.push([b0, 0, b2, a1, a2]);
  }
  return sections;
}

export function makeBandFilter(fLow: number, fHigh: number): (x: number) => number {
  const sections = butterCoeffs(fLow, fHigh);
  const state    = sections.map(() => [0, 0, 0, 0]);
  return (x: number): number => {
    let s = x;
    for (let i = 0; i < sections.length; i++) {
      const [b0, b1, b2, a1, a2] = sections[i];
      const [x1, x2, y1, y2]     = state[i];
      const y = b0 * s + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      state[i] = [s, x1, y, y1];
      s = y;
    }
    return s;
  };
}

export function rms(arr: number[]): number {
  if (arr.length === 0) return 0;
  return Math.sqrt(arr.reduce((s, v) => s + v * v, 0) / arr.length);
}

export function svgPath(pts: number[], h: number, yMin: number, yMax: number): string {
  if (pts.length < 2) return "";
  const range = yMax - yMin || 1;
  const step  = 100 / (pts.length - 1);
  return "M " + pts.map((v, i) => {
    const x = i * step;
    const y = h - ((v - yMin) / range * h);
    return `${x.toFixed(1)},${Math.max(0, Math.min(h, y)).toFixed(1)}`;
  }).join(" L ");
}
