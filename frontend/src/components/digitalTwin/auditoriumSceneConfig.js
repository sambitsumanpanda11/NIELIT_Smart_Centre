/**
 * Single config-driven geometry specification for Main Auditorium (AUD-CTR).
 *
 * Uses the database capacity (default 150) and configurable wheelchairSpaces.
 * Architectural dimensions default to 20.0 m × 15.0 m × 5.8 m and are marked
 * `assumed: true` because the DB stores floor-map units rather than metres.
 */
export function buildAuditoriumSceneConfig(capacity = 150, wheelchairSpaces = 0) {
  const safeCap = Math.max(0, Number(capacity) || 0);
  const safeWheelchair = Math.min(safeCap, Math.max(0, Number(wheelchairSpaces) || 0));
  const chairCount = safeCap - safeWheelchair;

  // Symmetric 3-block seating: 4 (left) + 7 (center) + 4 (right) = 15 seats/row
  // 150 seats = exactly 10 full rows inside 20 m x 15 m (assumed)
  const colsLeft = 4;
  const colsCenter = 7;
  const colsRight = 4;
  const seatsPerRow = colsLeft + colsCenter + colsRight;
  const colStep = 0.62;
  const rowStep = 0.86;
  const rowTierRise = 0.13;
  const innerAisleWidth = 1.1; // two aisles separating left/center/right blocks
  const firstRowZ = -2.4;

  const totalRows = Math.max(1, Math.ceil(chairCount / seatsPerRow));
  const contentWidth = seatsPerRow * colStep + innerAisleWidth * 2;
  const width = Math.max(20.0, Math.ceil(contentWidth + 6.0));
  const minDepthForRows = firstRowZ + totalRows * rowStep + 2.16 + 7.5;
  const depth = Math.max(15.0, Math.ceil(minDepthForRows));
  const height = 5.8;

  const centerHalf = (colsCenter * colStep) / 2;
  const chairs = [];
  for (let i = 0; i < chairCount; i += 1) {
    const row = Math.floor(i / seatsPerRow);
    const slot = i % seatsPerRow;
    let x = 0;
    if (slot < colsLeft) {
      x = -(centerHalf + innerAisleWidth + (colsLeft - slot - 0.5) * colStep);
    } else if (slot < colsLeft + colsCenter) {
      const c = slot - colsLeft;
      x = -centerHalf + (c + 0.5) * colStep;
    } else {
      const r = slot - colsLeft - colsCenter;
      x = centerHalf + innerAisleWidth + (r + 0.5) * colStep;
    }
    const z = firstRowZ + row * rowStep;
    const y = (row + 1) * rowTierRise;
    chairs.push({ x, y, z, row });
  }

  const wheelchairPositions = [];
  for (let i = 0; i < safeWheelchair; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const idx = Math.floor(i / 2);
    const x = side * (centerHalf + innerAisleWidth * 0.5);
    const z = firstRowZ - 0.35 + idx * 1.1;
    wheelchairPositions.push({ x, y: 0.02, z });
  }

  const stage = {
    width: 14.0,
    depth: 3.8,
    height: 0.85,
    centerZ: -depth / 2 + 1.9,
  };

  const doors = [
    { x: -6.4, z: depth / 2 - 0.09, width: 1.6, height: 2.15, label: 'EXIT' },
    { x: 6.4, z: depth / 2 - 0.09, width: 1.6, height: 2.15, label: 'EXIT' },
    { x: -width / 2 + 0.09, z: 3.8, width: 1.2, height: 2.1, rotY: Math.PI / 2, emergency: true, label: 'EXIT' },
    { x: width / 2 - 0.09, z: 3.8, width: 1.2, height: 2.1, rotY: -Math.PI / 2, emergency: true, label: 'EXIT' },
  ];

  const windows = [
    { x: -width / 2 + 0.09, y: 3.4, z: -0.5, rotY: Math.PI / 2 },
    { x: width / 2 - 0.09, y: 3.4, z: -0.5, rotY: -Math.PI / 2 },
  ];

  return {
    assumed: true,
    width,
    depth,
    height,
    seatsPerRow,
    totalRows,
    rowStep,
    rowTierRise,
    firstRowZ,
    innerAisleWidth,
    sideAisleWidth: Number(((width - contentWidth) / 2).toFixed(2)),
    contentWidth: Number(contentWidth.toFixed(2)),
    chairs,
    wheelchairPositions,
    stage,
    doors,
    windows,
  };
}
