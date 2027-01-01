/**
 * Single config-driven room geometry specification for RealisticRoomScene.
 *
 * Generates distinct layouts for Classrooms vs Computer Labs using each room's
 * own database capacity, room_type, and recorded seat/PC metadata.
 *
 * Because the database stores SVG floor-map units rather than physical metres,
 * every architectural dimension and fixture placement below is explicitly flagged
 * with `assumed: true`.
 */

export function buildRoomSceneConfig(room = {}, seatList = null) {
  const rawType = String(room?.room_type || room?.type || '').trim().toLowerCase();
  const isClassroom = rawType === 'classroom';
  const safeSeats = Math.max(
    0,
    Math.floor(Number(room?.capacity ?? seatList?.length ?? 0) || 0)
  );

  // Derive distinct grid dimensions from room type & capacity (never copy LAB-1 blindly)
  let cols;
  let colSpacing;
  let rowSpacing;
  let aisleGap;
  let deskWidth;
  let deskDepth;
  let hasWorkstationPcs;

  if (isClassroom) {
    // Classroom layout: paired rows with a centre aisle, no student PCs
    cols = safeSeats <= 16 ? 4 : safeSeats <= 32 ? 6 : 8;
    colSpacing = 1.05;
    rowSpacing = 1.25;
    aisleGap = 1.0;
    deskWidth = 0.85;
    deskDepth = 0.52;
    hasWorkstationPcs = false;
  } else {
    // Computer lab layout: wider workstation desks with PC clearance
    cols = safeSeats <= 12 ? 4 : safeSeats <= 24 ? 5 : 6;
    colSpacing = 1.55;
    rowSpacing = 2.0;
    aisleGap = safeSeats > 20 ? 0.6 : 0;
    deskWidth = 1.25;
    deskDepth = 0.7;
    hasWorkstationPcs = true;
  }

  const rows = Math.max(1, Math.ceil(safeSeats / cols));
  const halfCols = Math.ceil(cols / 2);
  const sideMargin = 1.3;
  const frontMargin = isClassroom ? 2.6 : 2.4;
  const backMargin = 1.5;

  const contentWidth = (cols - 1) * colSpacing + aisleGap + deskWidth;
  const width = Math.max(8.0, Number((contentWidth + sideMargin * 2).toFixed(2)));
  const depth = Math.max(9.0, Number((rows * rowSpacing + frontMargin + backMargin).toFixed(2)));
  const height = isClassroom ? 3.4 : 3.2;

  const startX = -contentWidth / 2 + deskWidth / 2;
  const startZ = -depth / 2 + frontMargin + 0.75;

  const seats = [];
  for (let i = 0; i < safeSeats; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const aisleOffset = c >= halfCols ? aisleGap : 0;
    const x = startX + c * colSpacing + aisleOffset;
    const z = startZ + r * rowSpacing;
    const adapterSeat = Array.isArray(seatList) ? seatList[i] : null;
    seats.push({
      index: i,
      seatId: adapterSeat?.id || `WS-${String(i + 1).padStart(2, '0')}`,
      hasPc: hasWorkstationPcs && (adapterSeat ? adapterSeat.hasPc !== false : true),
      deskPos: [Number(x.toFixed(3)), 0, Number(z.toFixed(3))],
      chairPos: [Number(x.toFixed(3)), 0, Number((z + (isClassroom ? 0.48 : 0.58)).toFixed(3))],
      rotationY: Math.PI,
    });
  }

  // Alternate door wall based on SVG map_x if available (left wing vs right wing)
  const mapX = Number(room?.map_x);
  const doorOnRight = Number.isFinite(mapX) ? mapX < 400 : true;
  const doorX = doorOnRight ? width / 2 - 0.04 : -width / 2 + 0.04;
  const windowX = doorOnRight ? -width / 2 + 0.04 : width / 2 - 0.04;
  const acX = doorOnRight ? width / 2 - 0.16 : -width / 2 + 0.16;
  const acRotY = doorOnRight ? -Math.PI / 2 : Math.PI / 2;

  // Scale fans & lights to actual room area
  const fanRows = depth > 12 ? 2 : 1;
  const fanCols = width > 10 ? 2 : 1;
  const ceilingFans = [];
  for (let fr = 0; fr < fanRows; fr++) {
    for (let fc = 0; fc < fanCols; fc++) {
      const fx = fanCols === 1 ? 0 : (fc === 0 ? -width * 0.22 : width * 0.22);
      const fz = fanRows === 1 ? 0 : (fr === 0 ? -depth * 0.14 : depth * 0.22);
      ceilingFans.push({ position: [Number(fx.toFixed(2)), height - 0.28, Number(fz.toFixed(2))], assumed: true });
    }
  }

  const lightRows = depth > 11 ? 3 : 2;
  const lights = [];
  for (let lr = 0; lr < lightRows; lr++) {
    const lz = -depth * 0.28 + (lr * (depth * 0.58)) / Math.max(1, lightRows - 1);
    lights.push({ position: [Number((-width * 0.22).toFixed(2)), height - 0.04, Number(lz.toFixed(2))], assumed: true });
    lights.push({ position: [Number((width * 0.22).toFixed(2)), height - 0.04, Number(lz.toFixed(2))], assumed: true });
  }

  return {
    roomCode: room?.room_number || room?.code || 'RM',
    roomName: room?.room_name || room?.name || (isClassroom ? 'Classroom' : 'Computer Lab'),
    roomType: room?.room_type || room?.type || (isClassroom ? 'Classroom' : 'Computer Lab'),
    isClassroom,
    capacity: safeSeats,
    cols,
    rows,
    dimensions: {
      width,
      depth,
      height,
      assumed: true,
    },
    deskDimensions: {
      width: deskWidth,
      depth: deskDepth,
      height: 0.75,
      assumed: true,
    },
    seats,
    instructorDesk: {
      position: [doorOnRight ? -width / 2 + 1.8 : width / 2 - 1.8, 0, -depth / 2 + 1.35],
      rotationY: 0,
      assumed: true,
    },
    door: {
      wall: doorOnRight ? 'right' : 'left',
      position: [doorX, 0, depth / 2 - 1.3],
      width: 1.0,
      height: 2.15,
      assumed: true,
    },
    windows: [
      { wall: doorOnRight ? 'left' : 'right', position: [windowX, 1.55, -depth * 0.22], width: 2.2, height: 1.3, assumed: true },
      { wall: doorOnRight ? 'left' : 'right', position: [windowX, 1.55, depth * 0.22], width: 2.2, height: 1.3, assumed: true },
    ],
    whiteboard: {
      position: [0, 1.55, -depth / 2 + 0.08],
      width: Math.min(4.4, width * 0.48),
      height: 1.35,
      assumed: true,
    },
    projector: {
      position: [0, height - 0.35, -depth / 2 + 2.8],
      assumed: true,
    },
    acUnits: [
      { position: [acX, height - 0.55, -depth * 0.18], rotationY: acRotY, assumed: true },
      ...(depth > 10 ? [{ position: [acX, height - 0.55, depth * 0.2], rotationY: acRotY, assumed: true }] : []),
    ],
    ceilingFans,
    lights,
    serverRack: isClassroom
      ? null
      : {
          position: [doorOnRight ? width / 2 - 0.65 : -width / 2 + 0.65, 0, -depth / 2 + 0.7],
          assumed: true,
        },
  };
}
