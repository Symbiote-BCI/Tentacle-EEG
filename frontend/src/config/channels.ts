export interface ChannelMeta {
  index: number;
  label: string;
  connected: boolean;
  color: string;
  pos3d: { x: number; y: number; z: number };
}

export const CHANNELS: ChannelMeta[] = [
  { index: 0,  label: "Oz",  connected: true,  color: "#A3E635", pos3d: { x:  0.00, y: -1.00, z:  0.02 } },
  { index: 1, label: "O1",  connected: true,  color: "#FBBF24", pos3d: { x: -0.31, y: -0.95, z:  0.05 } },
  { index: 2,  label: "O2",  connected: true,  color: "#34D399", pos3d: { x:  0.31, y: -0.95, z:  0.05 } },
  { index: 3,  label: "POz", connected: true,  color: "#E879F9", pos3d: { x:  0.00, y: -0.81, z:  0.59 } },
  { index: 12, label: "PO3", connected: false,  color: "#C084FC", pos3d: { x: -0.40, y: -0.77, z:  0.50 } },
  { index: 6,  label: "PO4", connected: false,  color: "#FB923C", pos3d: { x:  0.40, y: -0.77, z:  0.50 } },
  { index: 8,  label: "Pz",  connected: false,  color: "#FB7185", pos3d: { x:  0.00, y: -0.59, z:  0.81 } },
  { index: 14, label: "P3",  connected: false,  color: "#F472B6", pos3d: { x: -0.55, y: -0.55, z:  0.63 } },
  { index: 10,  label: "P4",  connected: false,  color: "#F87171", pos3d: { x:  0.55, y: -0.55, z:  0.63 } },
  { index: 16, label: "Cp1", connected: false,  color: "#38BDF8", pos3d: { x: -0.35, y: -0.35, z:  0.87 } },
  { index: 4,  label: "Cp2", connected: false,  color: "#22D3EE", pos3d: { x:  0.35, y: -0.35, z:  0.87 } },
  { index: 18, label: "Cz",  connected: false,  color: "#818CF8", pos3d: { x:  0.00, y:  0.00, z:  1.00 } },
  { index: 11, label: "C3",  connected: false,  color: "#60A5FA", pos3d: { x: -0.71, y:  0.00, z:  0.71 } },
  { index: 5,  label: "C4",  connected: false,  color: "#A78BFA", pos3d: { x:  0.71, y:  0.00, z:  0.71 } },
  { index: 7,  label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
  { index: 9,  label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
  { index: 13, label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
  { index: 15, label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
  { index: 17, label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
  { index: 19, label: "NC",  connected: false, color: "#444",    pos3d: { x: 0, y: 0, z: 0 } },
];

export const ACTIVE_CHANNELS = CHANNELS.filter((c) => c.connected);
export const TOTAL_CHANNELS = 20;
export const BUFFER_SIZE = 512;
