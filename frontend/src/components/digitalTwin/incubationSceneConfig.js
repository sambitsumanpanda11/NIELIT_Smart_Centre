/**
 * Single config-driven geometry specification for Incubation Centre (INC-01).
 *
 * Uses the database capacity (default 25). Architectural dimensions default to
 * 14.0 m × 10.0 m × 3.4 m and are marked `assumed: true` because the DB stores
 * floor-map units rather than physical metres.
 */
export function buildIncubationSceneConfig(capacity = 25) {
  const safeCap = Math.max(0, Math.floor(Number(capacity) || 0));
  const meetingSeats = Math.min(6, safeCap);
  const mentorSeats = Math.min(2, Math.max(0, safeCap - meetingSeats));
  const workstationSeats = Math.max(0, safeCap - meetingSeats - mentorSeats);

  // Organize startup desks into clean 4-seat clusters
  const workstations = [];
  const clusterOrigins = [
    [-2.5, 1.35],
    [1.1, 1.35],
    [-2.5, 3.6],
    [1.1, 3.6],
    [4.4, 3.2],
  ];
  for (let i = 0; i < workstationSeats; i += 1) {
    const clusterIdx = Math.floor(i / 4);
    const slot = i % 4;
    const origin = clusterOrigins[clusterIdx % clusterOrigins.length];
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const dx = (col - 0.5) * 1.26;
    const dz = row === 0 ? -0.42 : 0.42;
    const facingZ = row === 0 ? -1 : 1;
    workstations.push({
      id: `WS-${i + 1}`,
      x: origin[0] + dx,
      z: origin[1] + dz,
      facingZ,
      cluster: clusterIdx + 1,
    });
  }

  return {
    assumed: true,
    width: 14.0,
    depth: 10.0,
    height: 3.4,
    capacity: safeCap,
    meetingSeats,
    mentorSeats,
    workstationSeats,
    workstations,
    meetingRoom: { x: -4.1, z: -2.8, w: 4.8, d: 3.6 },
    mentorCabin: { x: 0.45, z: -2.9, w: 3.3, d: 3.2 },
    loungeZone: { x: 4.65, z: -2.6 },
    pantryZone: { x: 6.2, z: 1.5 },
    lockersZone: { x: -6.45, z: 2.3 },
    printerZone: { x: -6.15, z: 0.1 },
  };
}
