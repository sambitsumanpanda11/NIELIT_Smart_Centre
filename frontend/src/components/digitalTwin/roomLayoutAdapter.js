/**
 * Data-driven room layout adapter for the 3D Digital Twin.
 *
 * Converts existing PostgreSQL room, equipment, and PC occupancy API payloads
 * into a single room layout schema (metres, degrees) while keeping live
 * occupancy statuses strictly separate and keyed by seat ID.
 */

export const DESK_DIMENSIONS = {
  width: 1.2,
  depth: 0.6,
  height: 0.75,
  seatHeight: 0.45,
};

export const STATUS_META = {
  vacant: {
    label: 'Vacant',
    short: 'VACANT',
    color: '#16a34a',
    emissive: '#22c55e',
    bg: '#dcfce7',
    text: '#166534',
    border: '#86efac',
  },
  occupied: {
    label: 'Occupied',
    short: 'OCCUPIED',
    color: '#dc2626',
    emissive: '#ef4444',
    bg: '#fee2e2',
    text: '#991b1b',
    border: '#fca5a5',
  },
  offline: {
    label: 'Offline',
    short: 'OFFLINE',
    color: '#64748b',
    emissive: '#475569',
    bg: '#e2e8f0',
    text: '#334155',
    border: '#94a3b8',
  },
  fault: {
    label: 'Fault',
    short: 'FAULT',
    color: '#d97706',
    emissive: '#f59e0b',
    bg: '#fef3c7',
    text: '#92400e',
    border: '#fcd34d',
  },
};

export function normalizeSeatStatus(rawStatus, equipmentStatus) {
  const eq = String(equipmentStatus || '').trim().toLowerCase();
  const st = String(rawStatus || '').trim().toLowerCase();

  if (st === 'fault' || eq.includes('fault') || eq.includes('repair') || eq.includes('broken')) {
    return 'fault';
  }
  if (st === 'offline' || eq === 'inactive' || eq === 'maintenance' || eq.includes('offline')) {
    return 'offline';
  }
  if (st === 'occupied' || st === 'active_session' || st === 'in_use') {
    return 'occupied';
  }
  return 'vacant';
}

export function inferRoomType(room) {
  const rawType = String(room?.room_type || room?.type || '').trim().toLowerCase();
  const name = String(room?.name || room?.room_name || '').trim().toLowerCase();
  const code = String(room?.code || room?.room_number || '').trim().toUpperCase();

  if (rawType.includes('infrastructure') || code.includes('SRV') || name.includes('server')) {
    return 'infrastructure';
  }
  if (rawType.includes('computer lab') || (rawType.includes('lab') && !name.includes('drone'))) {
    return 'lab';
  }
  if (name.includes('drone') || rawType === 'lab') {
    return 'lab';
  }
  return 'classroom';
}

function buildSeatId(index) {
  return `WS-${String(index + 1).padStart(2, '0')}`;
}

/**
 * Generates the exact 3D layout schema for any room in PostgreSQL.
 *
 * Units: metres. Rotation: degrees around +Y.
 *   0   -> chair on +Z side, student faces -Z (back wall)
 *   180 -> chair on -Z side, student faces +Z (front wall)
 *   90  -> chair on +X side, student faces -X (instructor desk on right)
 *   -90 -> chair on -X side, student faces +X (classroom facing right whiteboard)
 */
export function buildRoomLayout({ room, labPcData = null, roomEquipment = [], attendance = null }) {
  const roomId = String(room?.code || room?.room_number || room?.id || 'room').toLowerCase();
  const roomName = room?.name || room?.room_name || room?.code || 'Room';
  const roomCode = room?.code || room?.room_number || '';
  const inferredType = inferRoomType(room);

  const pcItems = Array.isArray(labPcData?.pcs) ? labPcData.pcs : [];
  const hasLabWorkstations = pcItems.length > 1 || (inferredType === 'lab' && pcItems.length > 0);
  const type = hasLabWorkstations ? 'lab' : inferredType;

  const dbCapacity = Math.max(0, Number(room?.seats || room?.capacity) || 0);
  const rawPresent = attendance?.students_present;
  const hasAttendance =
    attendance !== null &&
    attendance !== undefined &&
    rawPresent !== null &&
    rawPresent !== undefined &&
    Number.isFinite(Number(rawPresent));
  const reportedPresent = hasAttendance ? Math.max(0, Number(rawPresent)) : null;
  const reportedCapacity = Number(attendance?.capacity ?? dbCapacity) || dbCapacity;
  const occupancyUnavailable = !hasAttendance;

  const seats = [];
  const statusBySeatId = {};

  if (type === 'lab' && pcItems.length > 0) {
    // Exactly one seat per unit of DB capacity (falls back to pcItems.length if capacity is 0).
    // Extra seats show "No PC assigned"; extra PCs beyond capacity are flagged as unassignedPcs.
    const seatCount = dbCapacity > 0 ? dbCapacity : pcItems.length;
    const cols = Math.max(4, Math.min(10, Math.ceil(seatCount / 4)));
    const colGap = 0.06;
    const stepX = DESK_DIMENSIONS.width + colGap;
    const blockWidth = cols * stepX - colGap;
    const aisleGap = 2.0; // central walking aisle between back-to-back islands
    const islandDepth = DESK_DIMENSIONS.depth * 2;
    const islandOffsetZ = aisleGap / 2 + islandDepth / 2;

    const frontIslandCenterZ = islandOffsetZ;
    const backIslandCenterZ = -islandOffsetZ;
    const roomWidth = Math.max(14, Number((blockWidth + 4.8).toFixed(2)));
    const roomDepth = Math.max(8, Number((islandDepth * 2 + aisleGap + 2.8).toFixed(2)));
    const blocksRightEdgeX = -roomWidth / 2 + 1.0 + blockWidth;

    const rowDefinitions = [
      { z: frontIslandCenterZ + DESK_DIMENSIONS.depth / 2, rotation: 0 },   // 1-8  (front-right to left)
      { z: frontIslandCenterZ - DESK_DIMENSIONS.depth / 2, rotation: 180 }, // 9-16
      { z: backIslandCenterZ + DESK_DIMENSIONS.depth / 2, rotation: 0 },    // 17-24
      { z: backIslandCenterZ - DESK_DIMENSIONS.depth / 2, rotation: 180 },  // 25-32
    ];

    let pcOccupiedCount = 0;
    for (let idx = 0; idx < seatCount; idx += 1) {
      const pc = pcItems[idx] || null;
      const seatId = buildSeatId(idx);
      const rowIdx = Math.min(3, Math.floor(idx / cols));
      const colIdx = idx % cols;
      const rowDef = rowDefinitions[rowIdx];

      const x = Number((blocksRightEdgeX - DESK_DIMENSIONS.width / 2 - colIdx * stepX).toFixed(3));
      const z = Number(rowDef.z.toFixed(3));

      if (pc) {
        const normalizedStatus = normalizeSeatStatus(pc.status, pc.equipment_status);
        if (normalizedStatus === 'occupied') pcOccupiedCount += 1;

        seats.push({
          id: seatId,
          number: idx + 1,
          equipmentId: pc.equipment_id ?? null,
          asset: pc.asset_code || pc.equipment_name || seatId,
          equipmentName: pc.equipment_name || `Workstation ${idx + 1}`,
          x,
          z,
          rotation: rowDef.rotation,
          hasPc: true,
          noPcAssigned: false,
          specs: pc.specs || null,
          specCompliance: pc.spec_compliance || 'no_target',
          specWarnings: Array.isArray(pc.spec_warnings) ? pc.spec_warnings : [],
        });

        statusBySeatId[seatId] = {
          status: normalizedStatus,
          studentId: pc.student_id || null,
          studentName: pc.student_name || null,
          allocatedAt: pc.allocated_at || null,
          lastReleasedAt: pc.last_released_at || null,
          lastReleasedBy: pc.last_released_by_name || pc.last_released_by_id || null,
          equipmentStatus: pc.equipment_status || 'Active',
          asset: pc.asset_code || pc.equipment_name || seatId,
          isApproximateSeat: false,
        };
      } else {
        seats.push({
          id: seatId,
          number: idx + 1,
          equipmentId: null,
          asset: 'No PC assigned',
          equipmentName: 'No PC assigned',
          x,
          z,
          rotation: rowDef.rotation,
          hasPc: false,
          noPcAssigned: true,
          specs: null,
          specCompliance: 'no_target',
          specWarnings: [],
        });

        statusBySeatId[seatId] = {
          status: 'vacant',
          studentId: null,
          studentName: null,
          allocatedAt: null,
          lastReleasedAt: null,
          lastReleasedBy: null,
          equipmentStatus: 'Unassigned',
          asset: 'No PC assigned',
          isApproximateSeat: false,
        };
      }
    }

    const unassignedPcs = pcItems.slice(seatCount).map((pc) => ({
      equipmentId: pc.equipment_id,
      assetCode: pc.asset_code || pc.equipment_name || `PC-${pc.equipment_id}`,
      equipmentName: pc.equipment_name || 'Workstation',
    }));

    // Source of truth for COUNT is /biometrics/classes-attendance.
    // pc-occupancy decides which specific PC seats are filled; if counts differ,
    // keep the attendance count and mark seat positions as approximate.
    const countsMismatch = hasAttendance && reportedPresent !== pcOccupiedCount;
    if (countsMismatch && reportedPresent > pcOccupiedCount) {
      let extraNeeded = reportedPresent - pcOccupiedCount;
      for (const seat of seats) {
        if (extraNeeded <= 0) break;
        if (statusBySeatId[seat.id].status === 'vacant') {
          statusBySeatId[seat.id] = {
            ...statusBySeatId[seat.id],
            status: 'occupied',
            studentId: null,
            studentName: null,
            isApproximateSeat: true,
          };
          extraNeeded -= 1;
        }
      }
    }

    const masterPc = labPcData?.master_pc || null;
    const instructor = {
      x: Number((blocksRightEdgeX + 1.55).toFixed(3)),
      z: -0.45,
      rotation: 90, // chair on right side (+X), facing students (-X)
      label: 'Instructor',
      asset: masterPc?.asset_code || null,
      equipmentName: masterPc?.equipment_name || 'Instructor Workstation',
      equipmentId: masterPc?.equipment_id ?? null,
      status: masterPc ? normalizeSeatStatus(masterPc.status, masterPc.equipment_status) : 'vacant',
    };

    return {
      layout: {
        roomId,
        roomCode,
        dbId: room?.dbId || room?.id || null,
        type: 'lab',
        name: roomName,
        size: { width: roomWidth, depth: roomDepth },
        seats,
        instructor,
        hasWhiteboard: true,
        whiteboardWall: 'right',
        isEmptyRoom: false,
      },
      statusBySeatId,
      masterStatus: instructor.status,
      counts: countStatuses(seats, statusBySeatId),
      occupancySummary: {
        reportedPresent,
        reportedCapacity,
        pcOccupiedCount,
        occupancyUnavailable,
        isApproximate: countsMismatch,
        source: hasAttendance ? 'classes-attendance' : 'unavailable',
        unassignedPcs,
        specTarget: labPcData?.spec_target || null,
      },
      otherEquipment: (Array.isArray(roomEquipment) ? roomEquipment : []).filter(
        (item) => String(item.category || '').trim().toLowerCase() !== 'computer'
      ),
    };
  }

  // Classrooms (and non-PC rooms with seat capacity): desks without PCs facing the right whiteboard
  if (type === 'classroom') {
    const seatCount = Math.max(0, Math.min(dbCapacity || 30, 80));
    const cols = Math.min(8, Math.max(4, Math.ceil(seatCount / 5)));
    const rows = Math.max(1, Math.ceil(seatCount / cols));
    const stepX = 1.65;
    const stepZ = 1.15;
    const gridWidth = cols * stepX;
    const gridDepth = rows * stepZ;
    const roomWidth = Math.max(11, Number((gridWidth + 4.4).toFixed(2)));
    const roomDepth = Math.max(7.5, Number((gridDepth + 2.4).toFixed(2)));
    const startX = -roomWidth / 2 + 1.25 + (cols - 1) * stepX;
    const startZ = -gridDepth / 2 + stepZ / 2;

    const fillCount = hasAttendance ? Math.min(reportedPresent, seatCount) : 0;

    for (let idx = 0; idx < seatCount; idx += 1) {
      const seatId = `S-${String(idx + 1).padStart(2, '0')}`;
      const col = Math.floor(idx / rows);
      const row = idx % rows;
      const x = Number((startX - col * stepX).toFixed(3));
      const z = Number((startZ + row * stepZ).toFixed(3));
      const isOccupied = idx < fillCount;

      seats.push({
        id: seatId,
        number: idx + 1,
        equipmentId: null,
        asset: `DESK-${String(idx + 1).padStart(2, '0')}`,
        equipmentName: `Student Desk ${idx + 1}`,
        x,
        z,
        rotation: -90, // facing right-wall whiteboard (+X)
        hasPc: false,
      });

      statusBySeatId[seatId] = {
        status: isOccupied ? 'occupied' : 'vacant',
        studentId: null,
        studentName: null,
        allocatedAt: attendance?.last_punch_time || null,
        lastReleasedAt: null,
        lastReleasedBy: null,
        equipmentStatus: 'Active',
        asset: `DESK-${String(idx + 1).padStart(2, '0')}`,
        isApproximateSeat: isOccupied,
      };
    }

    return {
      layout: {
        roomId,
        roomCode,
        dbId: room?.dbId || room?.id || null,
        type: 'classroom',
        name: roomName,
        size: { width: roomWidth, depth: roomDepth },
        seats,
        instructor: {
          x: Number((roomWidth / 2 - 1.55).toFixed(3)),
          z: 0,
          rotation: 90,
          label: 'Instructor',
          asset: pcItems[0]?.asset_code || null,
          equipmentName: pcItems[0]?.equipment_name || 'Instructor Desk',
          equipmentId: pcItems[0]?.equipment_id ?? null,
          status: pcItems[0] ? normalizeSeatStatus(pcItems[0].status, pcItems[0].equipment_status) : 'vacant',
        },
        hasWhiteboard: true,
        whiteboardWall: 'right',
        isEmptyRoom: seatCount === 0,
      },
      statusBySeatId,
      masterStatus: 'vacant',
      counts: countStatuses(seats, statusBySeatId),
      occupancySummary: {
        reportedPresent,
        reportedCapacity,
        pcOccupiedCount: 0,
        occupancyUnavailable,
        isApproximate: hasAttendance && reportedPresent > 0,
        source: hasAttendance ? 'classes-attendance' : 'unavailable',
      },
      otherEquipment: Array.isArray(roomEquipment) ? roomEquipment : [],
    };
  }

  // Only treat a room as empty if it has no capacity (never just because it has no PCs).
  // Non-PC rooms with capacity (e.g., Drone Lab = 50 seats) still render seats filled
  // from /biometrics/classes-attendance marked as approximate (no invented student names).
  if (type !== 'infrastructure' && dbCapacity > 0) {
    const seatCount = Math.min(dbCapacity, 80);
    const cols = Math.min(10, Math.max(5, Math.ceil(seatCount / 5)));
    const rows = Math.max(1, Math.ceil(seatCount / cols));
    const stepX = 1.65;
    const stepZ = 1.15;
    const gridWidth = cols * stepX;
    const gridDepth = rows * stepZ;
    const roomWidth = Math.max(12, Number((gridWidth + 4.0).toFixed(2)));
    const roomDepth = Math.max(8, Number((gridDepth + 2.4).toFixed(2)));
    const startX = -roomWidth / 2 + 1.2 + (cols - 1) * stepX;
    const startZ = -gridDepth / 2 + stepZ / 2;
    const fillCount = hasAttendance ? Math.min(reportedPresent, seatCount) : 0;

    for (let idx = 0; idx < seatCount; idx += 1) {
      const seatId = `S-${String(idx + 1).padStart(2, '0')}`;
      const col = Math.floor(idx / rows);
      const row = idx % rows;
      const x = Number((startX - col * stepX).toFixed(3));
      const z = Number((startZ + row * stepZ).toFixed(3));
      const isOccupied = idx < fillCount;

      seats.push({
        id: seatId,
        number: idx + 1,
        equipmentId: null,
        asset: 'No PC assigned',
        equipmentName: `Bench Seat ${idx + 1}`,
        x,
        z,
        rotation: -90,
        hasPc: false,
        noPcAssigned: true,
        specs: null,
        specCompliance: 'no_target',
        specWarnings: [],
      });

      statusBySeatId[seatId] = {
        status: isOccupied ? 'occupied' : 'vacant',
        studentId: null,
        studentName: null,
        allocatedAt: attendance?.last_punch_time || null,
        lastReleasedAt: null,
        lastReleasedBy: null,
        equipmentStatus: 'Active',
        asset: 'No PC assigned',
        isApproximateSeat: isOccupied,
      };
    }

    return {
      layout: {
        roomId,
        roomCode,
        dbId: room?.dbId || room?.id || null,
        type,
        name: roomName,
        size: { width: roomWidth, depth: roomDepth },
        seats,
        instructor: null,
        hasWhiteboard: false,
        whiteboardWall: 'right',
        isEmptyRoom: false,
      },
      statusBySeatId,
      masterStatus: 'vacant',
      counts: countStatuses(seats, statusBySeatId),
      occupancySummary: {
        reportedPresent,
        reportedCapacity,
        pcOccupiedCount: 0,
        occupancyUnavailable,
        isApproximate: hasAttendance && reportedPresent > 0,
        source: hasAttendance ? 'classes-attendance' : 'unavailable',
      },
      otherEquipment: Array.isArray(roomEquipment) ? roomEquipment : [],
    };
  }

  // Truly empty / infrastructure room (0 capacity)
  return {
    layout: {
      roomId,
      roomCode,
      dbId: room?.dbId || room?.id || null,
      type,
      name: roomName,
      size: { width: 10, depth: 7 },
      seats: [],
      instructor: null,
      hasWhiteboard: false,
      whiteboardWall: 'right',
      isEmptyRoom: true,
    },
    statusBySeatId,
    masterStatus: 'vacant',
    counts: { total: 0, vacant: 0, occupied: 0, offline: 0, fault: 0 },
    occupancySummary: {
      reportedPresent,
      reportedCapacity,
      pcOccupiedCount: 0,
      occupancyUnavailable,
      isApproximate: hasAttendance && reportedPresent > 0,
      source: hasAttendance ? 'classes-attendance' : 'unavailable',
    },
    otherEquipment: Array.isArray(roomEquipment) ? roomEquipment : [],
  };
}

export function countStatuses(seats, statusBySeatId) {
  const counts = { total: seats.length, vacant: 0, occupied: 0, offline: 0, fault: 0 };
  for (const seat of seats) {
    const st = statusBySeatId[seat.id]?.status || 'vacant';
    if (counts[st] !== undefined) counts[st] += 1;
  }
  return counts;
}
