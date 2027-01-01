/**
 * Single configuration source for the Realistic Drone Lab (room LAB, 50 seats).
 * All physical dimensions in metres are explicitly marked `assumed: true`
 * because the database stores only SVG floor-map units.
 */

export const DRONE_LAB_SCENE_CONFIG = {
  roomCode: 'LAB',
  roomName: 'Drone Lab',
  dimensions: {
    width: 18.0,
    depth: 14.0,
    height: 3.8,
    assumed: true,
    label: '18.0m × 14.0m × 3.8m (assumed dimensions)',
  },
  defaultSeatsPerBench: 5,
  instructorDesk: {
    position: [-2.0, 0, -5.2],
    rotationY: 0,
    assumed: true,
  },
  flightCage: {
    position: [6.0, 0, -0.5],
    width: 4.8,
    depth: 4.6,
    height: 3.2,
    assumed: true,
  },
  landingPad: {
    position: [6.0, 0.015, -0.5],
    radius: 1.35,
    assumed: true,
  },
  partsRack: {
    position: [-8.1, 0, -1.8],
    rotationY: Math.PI / 2,
    assumed: true,
  },
  chargingCabinet: {
    position: [-8.1, 0, 2.2],
    rotationY: Math.PI / 2,
    assumed: true,
  },
  toolWall: {
    position: [-8.86, 1.65, -0.1],
    rotationY: Math.PI / 2,
    width: 2.8,
    height: 1.4,
    assumed: true,
  },
  fireExtinguisher: {
    position: [-7.7, 0, 5.4],
    assumed: true,
  },
  door: {
    position: [-8.94, 0, 5.8],
    width: 1.1,
    height: 2.2,
    assumed: true,
  },
  windows: [
    { position: [0, 1.9, -6.94], width: 3.2, height: 1.4, assumed: true },
    { position: [-4.8, 1.9, -6.94], width: 2.6, height: 1.4, assumed: true },
  ],
  safetySigns: [
    { text: 'PROPELLERS OFF\nON BENCH', color: '#b45309', bg: '#fef3c7', position: [-2.0, 2.1, -6.88], rotationY: 0 },
    { text: 'LiPo SAFETY\nZONE', color: '#991b1b', bg: '#fee2e2', position: [-8.88, 2.25, 2.2], rotationY: Math.PI / 2 },
    { text: 'NO FLY\nOUTSIDE CAGE', color: '#1e3a8a', bg: '#dbeafe', position: [6.0, 2.9, -6.88], rotationY: 0 },
    { text: 'FIRE\nEXTINGUISHER', color: '#991b1b', bg: '#fee2e2', position: [-8.88, 1.6, 5.0], rotationY: Math.PI / 2 },
  ],
  acUnits: [
    { position: [3.2, 3.15, -6.82], rotationY: 0 },
    { position: [3.2, 3.15, 6.82], rotationY: Math.PI },
  ],
  ceilingFans: [
    { position: [-4.2, 3.45, -2.5] },
    { position: [-0.2, 3.45, -2.5] },
    { position: [-4.2, 3.45, 2.5] },
    { position: [-0.2, 3.45, 2.5] },
  ],
  lights: [
    { position: [-5.0, 3.76, -3.5] },
    { position: [-1.0, 3.76, -3.5] },
    { position: [-5.0, 3.76, 0.5] },
    { position: [-1.0, 3.76, 0.5] },
    { position: [-5.0, 3.76, 4.2] },
    { position: [-1.0, 3.76, 4.2] },
    { position: [6.0, 3.76, -0.5] },
  ],
};

/**
 * Generates clean non-overlapping positions for up to 10 team benches (5 seats each = 50)
 * inside the left/centre assembly area (leaving right side clear for the flight cage).
 */
export function buildBenchPositions(count = 10) {
  const cols = 2;
  const rows = Math.max(1, Math.ceil(count / cols));
  const xPositions = [-4.6, -0.7];
  const startZ = -3.1;
  const rowStep = rows <= 5 ? 2.15 : Math.min(2.15, 9.2 / rows);
  const positions = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    positions.push([xPositions[c], 0, Number((startZ + r * rowStep).toFixed(2))]);
  }
  return positions;
}
