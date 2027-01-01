/**
 * Single config-driven geometry specification for VLSI Lab (LAB-VLSI).
 *
 * Uses the database capacity (default 30). Architectural dimensions default to
 * 15.0 m × 12.0 m × 3.4 m and are marked `assumed: true` because the DB stores
 * floor-map units rather than physical metres.
 */
export function buildVlsiSceneConfig(capacity = 30) {
  const safeSeats = Math.max(0, Math.floor(Number(capacity) || 0));
  const cols = 6;
  const rows = Math.max(1, Math.ceil(safeSeats / cols));
  const colSpacing = 1.38;
  const rowSpacing = 1.48;
  const startX = -5.4;
  const startZ = -2.8;

  const workstations = Array.from({ length: safeSeats }).map((_, idx) => ({
    index: idx,
    col: idx % cols,
    row: Math.floor(idx / cols),
    x: startX + (idx % cols) * colSpacing,
    z: startZ + Math.floor(idx / cols) * rowSpacing,
  }));

  return {
    assumed: true,
    width: 15.0,
    depth: 12.0,
    height: 3.4,
    capacity: safeSeats,
    cols,
    rows,
    workstations,
    whiteboardPos: [-1.95, 1.62, -5.88],
    cabinetsPos: [-5.6, 0, -5.45],
    solderingPos: [-5.5, 0, 5.2],
    serverRackPos: [-3.2, 0, -5.2],
    exitDoorPos: [-7.4, 1.08, 3.6],
    fireExtinguisherPos: [-6.95, 0, 4.7],
  };
}
