import { toId } from './search.mjs';
export { spriteSlug, spriteUrls, avatarPalette, avatarMonogram } from './avatar.mjs';

export const MAX_TEAM_SIZE = 6;
export const MAX_SIDE_NODES = 8;
const RELEVANT_LINK_WINDOW = 12;

const TEAM_RADIUS = 34;
const SIDE_RADIUS = 30;

function resolvePokemon(nameOrId, lookup) {
  const id = toId(nameOrId);
  return lookup.get(id) || { id, en: nameOrId, zh: undefined };
}

function verticalTeamPositions(count, width, height) {
  const cx = width * 0.54;
  if (count <= 0) return [];
  if (count === 1) return [{ x: cx, y: height * 0.5 }];
  const topY = 96;
  const bottomY = height - 82;
  const span = bottomY - topY;
  return Array.from({ length: count }, (_, idx) => ({
    x: cx,
    y: topY + (span * idx) / (count - 1)
  }));
}

function relaxZone(nodes, bounds, minDx, minDy, iterations = 50) {
  for (let step = 0; step < iterations; step++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const nx = dx / minDx;
        const ny = dy / minDy;
        let norm = Math.hypot(nx, ny);
        if (norm < 0.001) {
          dx = ((i % 2) ? 1 : -1) * 4;
          dy = ((j % 2) ? 1 : -1) * 4;
          norm = Math.hypot(dx / minDx, dy / minDy);
        }
        if (norm < 1) {
          const overlap = (1 - norm) * 0.55;
          const pushX = (dx / (norm * minDx)) * minDx * overlap;
          const pushY = (dy / (norm * minDy)) * minDy * overlap;
          a.x -= pushX;
          a.y -= pushY;
          b.x += pushX;
          b.y += pushY;
        }
      }
    }
    for (const node of nodes) {
      node.x = Math.max(bounds.minX, Math.min(bounds.maxX, node.x));
      node.y = Math.max(bounds.minY, Math.min(bounds.maxY, node.y));
    }
  }
}

function layoutSideZone(nodes, anchorById, bounds, side) {
  if (!nodes.length) return;
  const count = nodes.length;
  const usableW = Math.max(1, bounds.maxX - bounds.minX);
  const usableH = Math.max(1, bounds.maxY - bounds.minY);

  const avgTeamY = node => {
    const ys = node.connectedTeamIds
      .map(tid => anchorById.get(tid)?.y)
      .filter(y => y !== undefined);
    return ys.length ? ys.reduce((sum, v) => sum + v, 0) / ys.length : (bounds.minY + bounds.maxY) / 2;
  };

  if (count <= 4) {
    // Single airy curved arc sorted by barycenter Y to minimize crossings
    const ordered = [...nodes].sort((a, b) => avgTeamY(a) - avgTeamY(b));
    ordered.forEach((node, idx) => {
      const frac = count === 1 ? 0.5 : idx / (count - 1);
      // Gentle arc bowing outward at middle
      const curve = Math.sin(frac * Math.PI);
      const baseX = side === 'left'
        ? bounds.maxX - usableW * (0.28 + curve * 0.24)
        : bounds.minX + usableW * (0.26 + curve * 0.24);
      const y = count === 1
        ? (bounds.minY + bounds.maxY) / 2
        : bounds.minY + usableH * (0.08 + frac * 0.84);
      node.x = baseX;
      node.y = y;
      node.col = 0;
    });
  } else {
    // 5-8 nodes: brickwork-staggered 2 columns so outer-column edges glide through inner-column gaps
    const innerCount = Math.ceil(count / 2);
    const inner = nodes.slice(0, innerCount).sort((a, b) => avgTeamY(a) - avgTeamY(b));
    const outer = nodes.slice(innerCount).sort((a, b) => avgTeamY(a) - avgTeamY(b));

    const innerX = side === 'left' ? bounds.maxX - usableW * 0.10 : bounds.minX + usableW * 0.12;
    const outerX = side === 'left' ? bounds.minX + usableW * 0.12 : bounds.maxX - usableW * 0.10;

    inner.forEach((node, idx) => {
      const frac = inner.length === 1 ? 0.5 : idx / (inner.length - 1);
      // Slight inward curve at top & bottom for organic feel
      const arcOffset = Math.sin(frac * Math.PI) * (side === 'left' ? -18 : 18);
      node.x = innerX + arcOffset;
      node.y = bounds.minY + usableH * (0.04 + frac * 0.92);
      node.col = 0;
    });

    outer.forEach((node, idx) => {
      // Place outer nodes right between the vertical slots of the inner column (brickwork)
      const frac = (idx + 0.5) / outer.length;
      const arcOffset = Math.sin(frac * Math.PI) * (side === 'left' ? -16 : 16);
      node.x = outerX + arcOffset;
      node.y = bounds.minY + usableH * (0.06 + frac * 0.88);
      node.col = 1;
    });
  }

  relaxZone(nodes, bounds, side === 'left' ? 142 : 134, 108, 48);
}

/**
 * Build the interactive team graph data structure.
 *
 * Rules:
 * - Center: up to 6 selected team members arranged in one vertical column.
 * - Left: up to 8 total recommended teammates aggregated across the team (no per-member 5 cap).
 * - Right: up to 8 total 劣势对手 (counters) aggregated across the team.
 */
export function buildTeamGraph({
  teamIds,
  detailsById,
  pokemonLookup,
  width = 1140,
  height = 640
}) {
  const uniqueTeam = [...new Set(teamIds.map(toId))].slice(0, MAX_TEAM_SIZE);
  const teamSet = new Set(uniqueTeam);

  const teamNodes = uniqueTeam.map((id, index) => {
    const info = resolvePokemon(id, pokemonLookup);
    return {
      id,
      en: info.en || id,
      zh: info.zh,
      usage: info.usage,
      rank: info.rank,
      role: 'team',
      slot: index + 1,
      score: info.usage || 0,
      degree: 0,
      connectedTeamIds: [],
      x: 0,
      y: 0
    };
  });

  // Pass 1: aggregate non-team teammates across the team (using meaningful top window per member
  // to avoid long-tail 0.1% noise turning the graph into a dense K_{m,n} web), then pick top 8 total.
  const rawTeammates = new Map();
  const rawTeammateEdges = [];

  for (const memberId of uniqueTeam) {
    const detail = detailsById.get(memberId);
    if (!detail) continue;

    const relevantMates = (detail.teammates || [])
      .filter(row => {
        const id = toId(row.name);
        return id && !teamSet.has(id);
      })
      .slice(0, RELEVANT_LINK_WINDOW);

    for (const row of relevantMates) {
      const target = resolvePokemon(row.name, pokemonLookup);
      let node = rawTeammates.get(target.id);
      if (!node) {
        node = {
          id: target.id,
          en: target.en || row.name,
          zh: row.zh || target.zh,
          usage: target.usage,
          rank: target.rank,
          role: 'teammate',
          score: 0,
          maxShare: 0,
          degree: 0,
          connectedTeamIds: [],
          x: 0,
          y: 0
        };
        rawTeammates.set(target.id, node);
      }
      if (!node.connectedTeamIds.includes(memberId)) {
        node.connectedTeamIds.push(memberId);
        node.degree += 1;
      }
      node.score += row.share || 0;
      node.maxShare = Math.max(node.maxShare, row.share || 0);

      rawTeammateEdges.push({
        id: `mate:${memberId}->${target.id}`,
        kind: 'teammate',
        source: memberId,
        target: target.id,
        weight: row.share || 0
      });
    }
  }

  const teammateNodes = [...rawTeammates.values()]
    .sort((a, b) => (b.degree - a.degree) || (b.score - a.score) || a.id.localeCompare(b.id))
    .slice(0, MAX_SIDE_NODES);

  const selectedTeammateSet = new Set(teammateNodes.map(node => node.id));
  const teammateEdges = rawTeammateEdges.filter(edge => selectedTeammateSet.has(edge.target));

  // Pass 2: aggregate non-team 劣势对手 across the team (excluding selected left teammates so
  // each side keeps its own pure edge style with zero orange/teal line stacking), then pick top 8 total.
  const rawCounters = new Map();
  const rawCounterEdges = [];

  for (const memberId of uniqueTeam) {
    const detail = detailsById.get(memberId);
    if (!detail) continue;

    const relevantCounters = (detail.counters || [])
      .filter(row => {
        const id = toId(row.name);
        return id && !teamSet.has(id) && !selectedTeammateSet.has(id);
      })
      .slice(0, RELEVANT_LINK_WINDOW);

    for (const row of relevantCounters) {
      const target = resolvePokemon(row.name, pokemonLookup);
      let node = rawCounters.get(target.id);
      if (!node) {
        node = {
          id: target.id,
          en: target.en || row.name,
          zh: row.zh || target.zh,
          usage: target.usage,
          rank: target.rank,
          role: 'counter',
          score: 0,
          maxProbability: 0,
          encounters: 0,
          degree: 0,
          connectedTeamIds: [],
          x: 0,
          y: 0
        };
        rawCounters.set(target.id, node);
      }
      if (!node.connectedTeamIds.includes(memberId)) {
        node.connectedTeamIds.push(memberId);
        node.degree += 1;
      }
      node.score += row.probability || 0;
      node.maxProbability = Math.max(node.maxProbability, row.probability || 0);
      node.encounters += row.encounters || 0;

      rawCounterEdges.push({
        id: `counter:${memberId}->${target.id}`,
        kind: 'counter',
        source: memberId,
        target: target.id,
        weight: row.probability || 0,
        deviation: row.deviation || 0,
        encounters: row.encounters || 0
      });
    }
  }

  const counterNodes = [...rawCounters.values()]
    .sort((a, b) => (b.degree - a.degree) || (b.score - a.score) || (b.maxProbability - a.maxProbability) || a.id.localeCompare(b.id))
    .slice(0, MAX_SIDE_NODES);

  const selectedCounterSet = new Set(counterNodes.map(node => node.id));
  const counterEdges = rawCounterEdges.filter(edge => selectedCounterSet.has(edge.target));

  // Pass 3: solid edges between selected team members
  const teamEdges = [];
  for (let i = 0; i < uniqueTeam.length; i++) {
    for (let j = i + 1; j < uniqueTeam.length; j++) {
      const a = uniqueTeam[i];
      const b = uniqueTeam[j];
      const detailA = detailsById.get(a);
      const detailB = detailsById.get(b);
      const shareAB = detailA?.teammates?.find(row => toId(row.name) === b)?.share || 0;
      const shareBA = detailB?.teammates?.find(row => toId(row.name) === a)?.share || 0;
      const synergy = Math.max(shareAB, shareBA);
      teamEdges.push({
        id: `team:${a}-${b}`,
        kind: 'team',
        source: a,
        target: b,
        sourceSlot: i,
        targetSlot: j,
        weight: synergy
      });
    }
  }

  // Dynamic height ensures 6 vertical team nodes and 8 side nodes have generous spacing
  const maxSideCount = Math.max(teammateNodes.length, counterNodes.length);
  const canvasHeight = teamNodes.length >= 6
    ? Math.max(height, 740)
    : (teamNodes.length >= 4 || maxSideCount >= 7)
      ? Math.max(height, 680)
      : height;

  // Center vertical column
  const teamCoords = verticalTeamPositions(teamNodes.length, width, canvasHeight);
  const anchorById = new Map();
  teamNodes.forEach((node, idx) => {
    node.x = teamCoords[idx].x;
    node.y = teamCoords[idx].y;
    anchorById.set(node.id, node);
  });

  // Left zone (spacious area for recommended teammates)
  layoutSideZone(
    teammateNodes,
    anchorById,
    { minX: width * 0.068, maxX: width * 0.39, minY: 96, maxY: canvasHeight - 78 },
    'left'
  );

  // Right zone (劣势对手)
  layoutSideZone(
    counterNodes,
    anchorById,
    { minX: width * 0.70, maxX: width * 0.932, minY: 96, maxY: canvasHeight - 78 },
    'right'
  );

  return {
    width,
    height: canvasHeight,
    nodes: [...teamNodes, ...teammateNodes, ...counterNodes],
    teamNodes,
    teammateNodes,
    counterNodes,
    edges: [...teamEdges, ...teammateEdges, ...counterEdges]
  };
}

function fanAngle(index, total, maxDeg = 34) {
  if (total <= 1) return 0;
  const frac = index / (total - 1) - 0.5;
  return (frac * 2 * maxDeg * Math.PI) / 180;
}

/**
 * Compute non-overlapping SVG path strings for every edge in the graph using
 * perimeter port fanning and outer-spine team arcs.
 */
export function computeEdgePaths(graph) {
  const nodeById = new Map(graph.nodes.map(node => [node.id, node]));
  const paths = new Map();

  // Group side-going edges per endpoint so ports fan evenly around each circle rim
  const sourceLeft = new Map();
  const sourceRight = new Map();
  const targetIncoming = new Map();

  const pushBucket = (map, key, item) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  };

  for (const edge of graph.edges) {
    if (edge.kind === 'team') continue;
    const src = nodeById.get(edge.source);
    const tgt = nodeById.get(edge.target);
    if (!src || !tgt) continue;
    const goesLeft = tgt.x < src.x;
    pushBucket(goesLeft ? sourceLeft : sourceRight, edge.source, { edge, otherY: tgt.y });
    pushBucket(targetIncoming, edge.target, { edge, otherY: src.y });
  }

  for (const list of [...sourceLeft.values(), ...sourceRight.values(), ...targetIncoming.values()]) {
    list.sort((a, b) => a.otherY - b.otherY || a.edge.id.localeCompare(b.edge.id));
  }

  const slotIndex = (map, key, edgeId) => {
    const list = map.get(key) || [];
    const idx = list.findIndex(item => item.edge.id === edgeId);
    return { idx: Math.max(0, idx), total: Math.max(1, list.length) };
  };

  for (const edge of graph.edges) {
    const src = nodeById.get(edge.source);
    const tgt = nodeById.get(edge.target);
    if (!src || !tgt) continue;

    if (edge.kind === 'team') {
      const span = Math.abs((edge.targetSlot ?? 1) - (edge.sourceSlot ?? 0));
      const sameCol = Math.abs(src.x - tgt.x) < 18;
      if (sameCol && span === 1) {
        // Adjacent vertical pair: crisp straight line between bottom of upper caption & top of lower circle
        const upper = src.y < tgt.y ? src : tgt;
        const lower = src.y < tgt.y ? tgt : src;
        const startY = upper.y + TEAM_RADIUS + 18;
        const endY = lower.y - TEAM_RADIUS - 2;
        if (endY > startY + 4) {
          paths.set(edge.id, `M ${upper.x.toFixed(1)} ${startY.toFixed(1)} L ${lower.x.toFixed(1)} ${endY.toFixed(1)}`);
        } else {
          paths.set(edge.id, `M ${upper.x.toFixed(1)} ${(upper.y + TEAM_RADIUS).toFixed(1)} L ${lower.x.toFixed(1)} ${(lower.y - TEAM_RADIUS).toFixed(1)}`);
        }
      } else if (sameCol && span >= 2) {
        // Non-adjacent vertical pair: bow cleanly outside the vertical column so it never slices intermediate circles
        const upper = src.y < tgt.y ? src : tgt;
        const lower = src.y < tgt.y ? tgt : src;
        const dir = ((edge.sourceSlot ?? 0) + (edge.targetSlot ?? 0)) % 2 === 0 ? 1 : -1;
        const bow = 46 + (span - 2) * 18 + ((edge.sourceSlot ?? 0) % 2) * 10;
        const sx = upper.x + dir * (TEAM_RADIUS * 0.88);
        const sy = upper.y + 10;
        const tx = lower.x + dir * (TEAM_RADIUS * 0.88);
        const ty = lower.y - 10;
        const cx = upper.x + dir * (TEAM_RADIUS + bow);
        const cy = (sy + ty) / 2;
        paths.set(edge.id, `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`);
      } else {
        paths.set(edge.id, curvedEdgePath(src, tgt, 'team'));
      }
      continue;
    }

    // Left / right side edges with perimeter port fanning & distinct curve lanes
    const goesLeft = tgt.x < src.x;
    const sPort = slotIndex(goesLeft ? sourceLeft : sourceRight, edge.source, edge.id);
    const tPort = slotIndex(targetIncoming, edge.target, edge.id);

    const sAngle = fanAngle(sPort.idx, sPort.total, 36);
    const tAngle = fanAngle(tPort.idx, tPort.total, 34);
    const dir = goesLeft ? -1 : 1;

    const sx = src.x + dir * Math.cos(sAngle) * TEAM_RADIUS;
    const sy = src.y + Math.sin(sAngle) * TEAM_RADIUS;
    const tx = tgt.x - dir * Math.cos(tAngle) * SIDE_RADIUS;
    const ty = tgt.y + Math.sin(tAngle) * SIDE_RADIUS;

    const dx = tx - sx;
    // Slight lane shift by port index keeps parallel edges cleanly separated along their curves
    const laneBias = (sPort.idx - (sPort.total - 1) / 2) * 0.03;
    const c1Frac = Math.max(0.24, Math.min(0.52, 0.36 + laneBias));
    const c2Frac = Math.max(0.24, Math.min(0.52, 0.36 - laneBias));
    const c1x = sx + dx * c1Frac;
    const c2x = tx - dx * c2Frac;

    paths.set(edge.id, `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${sy.toFixed(1)}, ${c2x.toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`);
  }

  return paths;
}

export function curvedEdgePath(source, target, kind) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  if (kind === 'team') {
    const mx = (source.x + target.x) / 2;
    const my = (source.y + target.y) / 2;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(34, dist * 0.16);
    const nx = -dy / dist;
    const ny = dx / dist;
    return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} Q ${(mx + nx * bend).toFixed(1)} ${(my + ny * bend).toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
  }
  const c1x = source.x + dx * 0.38;
  const c2x = target.x - dx * 0.38;
  return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} C ${c1x.toFixed(1)} ${source.y.toFixed(1)}, ${c2x.toFixed(1)} ${target.y.toFixed(1)}, ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
}
