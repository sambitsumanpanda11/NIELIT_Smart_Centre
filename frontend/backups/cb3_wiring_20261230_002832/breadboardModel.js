/**
 * Pure JavaScript 400-Tie-Point Half-Size Breadboard Electrical & Coordinate Model
 *
 * Topology (EXACTLY 400 unique holes):
 * - Top power rails (2 independent horizontal rails, 25 holes each = 50 holes):
 *     tp_pos_1..tp_pos_25  (net: 'rail_top_pos')
 *     tp_neg_1..tp_neg_25  (net: 'rail_top_neg')
 * - Top terminal strips a–e × 30 columns (150 holes):
 *     Each half-column (a..e) shares 1 internal net: 'strip_top_<col>'
 * - Central DIP isolation channel (no internal electrical connection across e <-> f)
 * - Bottom terminal strips f–j × 30 columns (150 holes):
 *     Each half-column (f..j) shares 1 internal net: 'strip_bot_<col>'
 * - Bottom power rails (2 independent horizontal rails, 25 holes each = 50 holes):
 *     bp_pos_1..bp_pos_25  (net: 'rail_bot_pos')
 *     bp_neg_1..bp_neg_25  (net: 'rail_bot_neg')
 *
 * Total holes = 50 + 150 + 150 + 50 = 400.
 * Scale convention: 1 Three.js unit = 10 mm; standard hole pitch = 0.254 units (2.54 mm).
 * Origin (0, 0, 0) is the center of the breadboard's top surface (y = height / 2).
 */

export const DEFAULT_BREADBOARD_CONFIG = {
  pitch: 0.254,
  cols: 30,
  railHoles: 25,
  bodyWidth: 8.3,     // ~83 mm (X axis)
  bodyDepth: 5.5,     // ~55 mm (Z axis)
  bodyHeight: 0.85,   // ~8.5 mm (Y axis)
  topSurfaceY: 0.425, // top face when body centered at y = 0
  dipChannelGap: 0.762, // 3 × 2.54 mm spacing between row e and row f
  railOffsetFromCenter: 2.15,
  railSpacing: 0.254,
};

export const TOP_ROWS = ['a', 'b', 'c', 'd', 'e'];
export const BOT_ROWS = ['f', 'g', 'h', 'i', 'j'];

function round4(n) {
  return Number(n.toFixed(4));
}

/**
 * Generates a deterministic 400-hole breadboard model.
 * @param {Partial<typeof DEFAULT_BREADBOARD_CONFIG>} overrides
 */
export function createBreadboardModel(overrides = {}) {
  const cfg = { ...DEFAULT_BREADBOARD_CONFIG, ...overrides };
  const holes = [];
  const holesById = new Map();
  const internalGroups = new Map(); // internalNetId -> string[] holeIds

  const addHole = (hole) => {
    holes.push(hole);
    holesById.set(hole.id, hole);
    if (!internalGroups.has(hole.internalNetId)) {
      internalGroups.set(hole.internalNetId, []);
    }
    internalGroups.get(hole.internalNetId).push(hole.id);
  };

  const termStartX = -((cfg.cols - 1) * cfg.pitch) / 2;

  // Center of each terminal strip bank relative to Z = 0 DIP channel
  const halfGap = cfg.dipChannelGap / 2;

  // Top terminal bank: rows a..e (a farthest from center, e closest to DIP gap)
  TOP_ROWS.forEach((row, rIdx) => {
    const distFromCenter = halfGap + (TOP_ROWS.length - 1 - rIdx) * cfg.pitch;
    const z = round4(-distFromCenter);
    for (let col = 1; col <= cfg.cols; col += 1) {
      const x = round4(termStartX + (col - 1) * cfg.pitch);
      addHole({
        id: `${row}${col}`,
        zone: 'terminal_top',
        row,
        col,
        polarity: null,
        internalNetId: `strip_top_${col}`,
        position: [x, cfg.topSurfaceY, z],
      });
    }
  });

  // Bottom terminal bank: rows f..j (f closest to DIP gap, j farthest from center)
  BOT_ROWS.forEach((row, rIdx) => {
    const distFromCenter = halfGap + rIdx * cfg.pitch;
    const z = round4(distFromCenter);
    for (let col = 1; col <= cfg.cols; col += 1) {
      const x = round4(termStartX + (col - 1) * cfg.pitch);
      addHole({
        id: `${row}${col}`,
        zone: 'terminal_bot',
        row,
        col,
        polarity: null,
        internalNetId: `strip_bot_${col}`,
        position: [x, cfg.topSurfaceY, z],
      });
    }
  });

  // Power rails (25 holes grouped in 5 clusters of 5 along X, matching standard 400-pt boards)
  const addPowerRail = (zone, prefix, internalNetId, polarity, zPos) => {
    // 5 clusters of 5 holes with 1-pitch gap between clusters => 29 total pitch spans
    const totalSpans = cfg.railHoles + 4 - 1;
    const railStartX = -(totalSpans * cfg.pitch) / 2;
    for (let i = 0; i < cfg.railHoles; i += 1) {
      const clusterIndex = Math.floor(i / 5);
      const x = round4(railStartX + (i + clusterIndex) * cfg.pitch);
      addHole({
        id: `${prefix}_${i + 1}`,
        zone,
        row: polarity === 'pos' ? '+' : '-',
        col: i + 1,
        polarity,
        internalNetId,
        position: [x, cfg.topSurfaceY, round4(zPos)],
      });
    }
  };

  // Top rails (independent from bottom rails and from each other)
  addPowerRail('rail_top', 'tp_neg', 'rail_top_neg', 'neg', -(cfg.railOffsetFromCenter + cfg.railSpacing));
  addPowerRail('rail_top', 'tp_pos', 'rail_top_pos', 'pos', -cfg.railOffsetFromCenter);

  // Bottom rails (independent from top rails and from each other)
  addPowerRail('rail_bot', 'bp_pos', 'rail_bot_pos', 'pos', cfg.railOffsetFromCenter);
  addPowerRail('rail_bot', 'bp_neg', 'rail_bot_neg', 'neg', cfg.railOffsetFromCenter + cfg.railSpacing);

  return {
    config: cfg,
    holes,
    holesById,
    internalGroups,
    getHole(id) {
      return holesById.get(id) || null;
    },
    getHolePosition(id) {
      const h = holesById.get(id);
      return h ? h.position : null;
    },
  };
}

export const BREADBOARD_400 = createBreadboardModel();
