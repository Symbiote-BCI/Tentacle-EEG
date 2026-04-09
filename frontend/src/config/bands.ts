export const BANDS = [
  { id: "delta", label: "δ Delta", hz: "0.5–4",  fLow: 0.5, fHigh: 4  },
  { id: "theta", label: "θ Theta", hz: "4–8",    fLow: 4,   fHigh: 8  },
  { id: "alpha", label: "α Alpha", hz: "8–13",   fLow: 8,   fHigh: 13 },
  { id: "beta",  label: "β Beta",  hz: "13–30",  fLow: 13,  fHigh: 30 },
  { id: "gamma", label: "γ Gamma", hz: "30–45",  fLow: 30,  fHigh: 45 },
] as const;
