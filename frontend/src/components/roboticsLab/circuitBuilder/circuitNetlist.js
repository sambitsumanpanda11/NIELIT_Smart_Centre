/**
 * Pure JavaScript Electrical Netlist Engine (Union-Find with Path Compression & Rank)
 *
 * Manages:
 * - Breadboard internal strip & power-rail connectivity
 * - External jumper wires
 * - Component terminal connections
 * - Duplicate & invalid connection protection
 * - Deterministic, stable net identifiers
 *
 * NOTE: Connectivity only — does NOT perform electrical simulation.
 */

class UnionFind {
  constructor() {
    this.parent = new Map();
    this.rank = new Map();
  }

  ensure(node) {
    if (!this.parent.has(node)) {
      this.parent.set(node, node);
      this.rank.set(node, 0);
    }
  }

  find(node) {
    this.ensure(node);
    let root = node;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root);
    }
    let cur = node;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur);
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    const rankA = this.rank.get(ra);
    const rankB = this.rank.get(rb);
    if (rankA < rankB) {
      this.parent.set(ra, rb);
    } else if (rankA > rankB) {
      this.parent.set(rb, ra);
    } else {
      this.parent.set(rb, ra);
      this.rank.set(ra, rankA + 1);
    }
    return true;
  }
}

/**
 * Builds a normalized undirected edge key to detect duplicates.
 */
function edgeKey(a, b) {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

/**
 * Creates a pure netlist from a breadboard model, optional component bindings, and jumper wires.
 *
 * @param {object} params
 * @param {object} params.breadboard - Model returned by createBreadboardModel()
 * @param {Array<{from: string, to: string, id?: string}>} [params.wires]
 * @param {Array<{componentId: string, terminalId: string, nodeId: string}>} [params.terminals]
 * @param {Array<[string, string]>} [params.internalLinks] - Permanent component-internal shorts (e.g. tactile switch legs)
 */
export function buildCircuitNetlist({ breadboard, wires = [], terminals = [], internalLinks = [] } = {}) {
  const uf = new UnionFind();
  const seenEdges = new Set();
  const rejectedConnections = [];
  const acceptedWires = [];
  const terminalNodes = new Map();

  // 1. Register all breadboard holes & internal strip/rail connections
  if (breadboard?.internalGroups) {
    for (const members of breadboard.internalGroups.values()) {
      if (!Array.isArray(members) || members.length === 0) continue;
      const anchor = members[0];
      uf.ensure(anchor);
      for (let i = 1; i < members.length; i += 1) {
        uf.union(anchor, members[i]);
      }
    }
  }

  // 2. Bind component terminals (format: 'cmp:<componentId>:<terminalId>')
  for (const t of terminals) {
    if (!t || !t.componentId || !t.terminalId || !t.nodeId) {
      rejectedConnections.push({ kind: 'terminal', reason: 'invalid_terminal', entry: t });
      continue;
    }
    const termNode = `cmp:${t.componentId}:${t.terminalId}`;
    terminalNodes.set(termNode, t.nodeId);
    uf.union(termNode, t.nodeId);
  }

  // 2b. Union permanent component-internal links (e.g., tactile switch leg pairs)
  for (const link of internalLinks) {
    if (!Array.isArray(link) || link.length !== 2 || !link[0] || !link[1]) continue;
    uf.union(link[0], link[1]);
  }

  // 3. Apply external jumper wires with self-loop & duplicate protection
  for (const w of wires) {
    if (!w || typeof w.from !== 'string' || typeof w.to !== 'string' || !w.from || !w.to) {
      rejectedConnections.push({ kind: 'wire', reason: 'invalid_endpoint', entry: w });
      continue;
    }
    if (w.from === w.to) {
      rejectedConnections.push({ kind: 'wire', reason: 'self_loop', entry: w });
      continue;
    }
    const key = edgeKey(w.from, w.to);
    if (seenEdges.has(key)) {
      rejectedConnections.push({ kind: 'wire', reason: 'duplicate_wire', entry: w });
      continue;
    }
    seenEdges.add(key);
    acceptedWires.push(w);
    uf.union(w.from, w.to);
  }

  // 4. Build stable net IDs sorted lexicographically by smallest member node
  const rootToMembers = new Map();
  for (const node of uf.parent.keys()) {
    const root = uf.find(node);
    if (!rootToMembers.has(root)) rootToMembers.set(root, []);
    rootToMembers.get(root).push(node);
  }

  const nets = [];
  const nodeToNetId = new Map();
  const sortedGroups = Array.from(rootToMembers.values())
    .map((m) => m.sort())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  sortedGroups.forEach((members, idx) => {
    const netId = `net_${String(idx + 1).padStart(3, '0')}`;
    nets.push({ id: netId, members });
    for (const m of members) {
      nodeToNetId.set(m, netId);
    }
  });

  const netsById = new Map(nets.map((n) => [n.id, n]));

  return {
    nets,
    acceptedWires,
    rejectedConnections,
    terminalNodes,
    getNetId(nodeId) {
      return nodeToNetId.get(nodeId) || null;
    },
    areConnected(nodeA, nodeB) {
      const netA = nodeToNetId.get(nodeA);
      const netB = nodeToNetId.get(nodeB);
      if (!netA || !netB) return false;
      return netA === netB;
    },
    getNetMembers(nodeId) {
      const netId = nodeToNetId.get(nodeId);
      if (!netId) return [];
      return [...(netsById.get(netId)?.members || [])];
    },
    getConnectedComponentsCount() {
      return nets.length;
    },
  };
}
