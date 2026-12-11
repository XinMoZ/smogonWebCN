import { toId } from './search.mjs';

export const MAX_TEAM_SIZE = 6;
export const TEAMMATE_LIMIT = 5;
export const COUNTER_LIMIT = 5;

const HYPHENATED_SPECIES = new Set([
  'ho-oh',
  'porygon-z',
  'jangmo-o',
  'hakamo-o',
  'kommo-o',
  'wo-chien',
  'chien-pao',
  'ting-lu',
  'chi-yu',
  'type: null'
]);

const AVATAR_PALETTES = [
  ['#1b764e', '#34d399'],
  ['#2563eb', '#60a5fa'],
  ['#7c3aed', '#a78bfa'],
  ['#c2410c', '#fb923c'],
  ['#0f766e', '#2dd4bf'],
  ['#be185d', '#f472b6'],
  ['#a16207', '#facc15'],
  ['#4338ca', '#818cf8']
];

export function spriteSlug(entry) {
  const en = String(entry?.en || entry?.id || '').trim();
  const lower = en.toLowerCase();
  if (!en) return '';
  if (HYPHENATED_SPECIES.has(lower)) return toId(en);
  if (lower === 'nidoran-f' || lower === 'nidoran♀') return 'nidoranf';
  if (lower === 'nidoran-m' || lower === 'nidoran♂') return 'nidoranm';
  const parts = en.split('-');
  if (parts.length === 1) return toId(en);
  const base = toId(parts[0]);
  const form = toId(parts.slice(1).join(''));
  return form ? `${base}-${form}` : base;
}

export function spriteUrls(entry) {
  const slug = spriteSlug(entry);
  const id = entry?.id || toId(entry?.en || '');
  const urls = [];
  if (slug) urls.push(`https://play.pokemonshowdown.com/sprites/dex/${slug}.png`);
  if (id && id !== slug) urls.push(`https://play.pokemonshowdown.com/sprites/dex/${id}.png`);
  if (slug) urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`);
  return urls;
}

export function avatarPalette(id) {
  let hash = 0;
  for (const ch of String(id || '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export function avatarMonogram(entry) {
  const zh = String(entry?.zh || '').replace(/（.*?）|\(.*?\)/g, '').trim();
  if (zh) return zh.slice(0, 2);
  const en = String(entry?.en || entry?.id || '?').trim();
  return en.slice(0, 2).toUpperCase();
}

function resolvePokemon(nameOrId, lookup) {
  const id = toId(nameOrId);
  return lookup.get(id) || { id, en: nameOrId, zh: undefined };
}

function centerPositions(count, width, height) {
  const cx = width * 0.55;
  const cy = height * 0.5;
  const presets = {
    1: [[0, 0]],
    2: [[0, -0.22], [0, 0.22]],
    3: [[0, -0.27], [-0.048, 0.17], [0.048, 0.17]],
    4: [[0, -0.30], [-0.058, 0], [0.058, 0], [0, 0.30]],
    5: [[0, -0.32], [-0.064, -0.08], [0.064, -0.08], [-0.044, 0.27], [0.044, 0.27]],
    6: [[-0.048, -0.30], [0.048, -0.30], [-0.068, 0], [0.068, 0], [-0.048, 0.30], [0.048, 0.30]]
  };
  const coords = presets[Math.min(count, 6)] || [];
  return coords.map(([dx, dy]) => ({
    x: cx + dx * width,
    y: cy + dy * height
  }));
}

function relaxZone(nodes, bounds, minDx, minDy, iterations = 54) {
  for (let step = 0; step < iterations; step++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        // Elliptical separation accounts for wide caption pills underneath circular avatars
        const nx = dx / minDx;
        const ny = dy / minDy;
        let norm = Math.hypot(nx, ny);
        if (norm < 0.001) {
          dx = ((i % 2) ? 1 : -1) * 4;
          dy = ((j % 2) ? 1 : -1) * 4;
          norm = Math.hypot(dx / minDx, dy / minDy);
        }
        if (norm < 1) {
          const overlap = (1 - norm) * 0.56;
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

function layoutOrganicZone(nodes, anchorById, bounds, side) {
  if (!nodes.length) return;
  const count = nodes.length;
  const cols = side === 'left'
    ? (count <= 4 ? 2 : count <= 10 ? 3 : 4)
    : (count <= 4 ? 1 : count <= 10 ? 2 : 3);

  const usableW = Math.max(1, bounds.maxX - bounds.minX);
  const usableH = Math.max(1, bounds.maxY - bounds.minY);

  // Partition into columns by priority tier, then sort each column vertically by connected team Y
  const buckets = Array.from({ length: cols }, () => []);
  nodes.forEach((node, idx) => {
    const tier = Math.min(cols - 1, Math.floor((idx * cols) / Math.max(count, 1)));
    buckets[tier].push(node);
  });

  const avgTeamY = node => {
    const ys = node.connectedTeamIds
      .map(tid => anchorById.get(tid)?.y)
      .filter(y => y !== undefined);
    return ys.length ? ys.reduce((sum, v) => sum + v, 0) / ys.length : (bounds.minY + bounds.maxY) / 2;
  };

  buckets.forEach((colNodes, tier) => {
    colNodes.sort((a, b) => avgTeamY(a) - avgTeamY(b));
    const colFrac = cols === 1 ? 0.5 : tier / (cols - 1);
    const baseX = side === 'left'
      ? bounds.maxX - colFrac * usableW
      : bounds.minX + colFrac * usableW;

    const colLen = colNodes.length;
    colNodes.forEach((node, rowIdx) => {
      // Stagger alternate columns slightly in Y for an organic hexagonal constellation feel
      const stagger = (tier % 2 === 1 && colLen > 1) ? 0.06 : 0;
      const evenFrac = colLen === 1 ? 0.5 : (rowIdx + 0.35) / (colLen - 0.3);
      const clampedFrac = Math.max(0, Math.min(1, evenFrac + stagger));
      const evenY = bounds.minY + clampedFrac * usableH;
      const targetY = avgTeamY(node);
      const jitterX = (((rowIdx * 29 + tier * 17) % 15) - 7) * (side === 'left' ? 1.8 : 1.2);

      node.x = Math.max(bounds.minX, Math.min(bounds.maxX, baseX + jitterX));
      node.y = Math.max(bounds.minY, Math.min(bounds.maxY, evenY * 0.78 + targetY * 0.22));
    });
  });

  const minDx = count > 14 ? 116 : side === 'left' ? 132 : 126;
  const minDy = count > 14 ? 96 : 106;
  relaxZone(nodes, bounds, minDx, minDy, 60);
}

/**
 * Build the interactive team graph data structure.
 *
 * @param {object} options
 * @param {string[]} options.teamIds - ordered list of selected Pokémon IDs (max 6)
 * @param {Map<string, object>} options.detailsById - map of pokemonId -> snapshot detail
 * @param {Map<string, object>} options.pokemonLookup - map of pokemonId -> merged catalog+snapshot entry
 * @param {number} [options.width=1120]
 * @param {number} [options.height=640]
 */
export function buildTeamGraph({
  teamIds,
  detailsById,
  pokemonLookup,
  width = 1120,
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

  const teammateMap = new Map();
  const counterMap = new Map();
  const teammateEdges = [];
  const counterEdges = [];

  // Pass 1: Top 5 common teammates per team member, minus Pokémon already in the team
  for (const memberId of uniqueTeam) {
    const detail = detailsById.get(memberId);
    if (!detail) continue;

    const topTeammates = (detail.teammates || []).slice(0, TEAMMATE_LIMIT);
    for (const row of topTeammates) {
      const target = resolvePokemon(row.name, pokemonLookup);
      if (!target.id || teamSet.has(target.id)) continue;

      let node = teammateMap.get(target.id);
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
          counteredTeamIds: [],
          x: 0,
          y: 0
        };
        teammateMap.set(target.id, node);
      }
      if (!node.connectedTeamIds.includes(memberId)) {
        node.connectedTeamIds.push(memberId);
        node.degree += 1;
      }
      node.score += row.share || 0;
      node.maxShare = Math.max(node.maxShare, row.share || 0);

      teammateEdges.push({
        id: `mate:${memberId}->${target.id}`,
        kind: 'teammate',
        source: memberId,
        target: target.id,
        weight: row.share || 0
      });
    }
  }

  // Pass 2: Top counters per team member, minus Pokémon already in the team
  for (const memberId of uniqueTeam) {
    const detail = detailsById.get(memberId);
    if (!detail) continue;

    const topCounters = (detail.counters || []).slice(0, COUNTER_LIMIT);
    for (const row of topCounters) {
      const target = resolvePokemon(row.name, pokemonLookup);
      if (!target.id || teamSet.has(target.id)) continue;

      // If already on the left as a recommended teammate, keep one node and preserve the counter edge
      if (teammateMap.has(target.id)) {
        const dual = teammateMap.get(target.id);
        if (!dual.counteredTeamIds.includes(memberId)) {
          dual.counteredTeamIds.push(memberId);
        }
        dual.isDualThreat = true;
      } else {
        let node = counterMap.get(target.id);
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
          counterMap.set(target.id, node);
        }
        if (!node.connectedTeamIds.includes(memberId)) {
          node.connectedTeamIds.push(memberId);
          node.degree += 1;
        }
        node.score += row.probability || 0;
        node.maxProbability = Math.max(node.maxProbability, row.probability || 0);
        node.encounters += row.encounters || 0;
      }

      counterEdges.push({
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

  // Solid edges connecting selected team members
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
        weight: synergy
      });
    }
  }

  const teammateNodes = [...teammateMap.values()].sort(
    (a, b) => (b.degree - a.degree) || (b.score - a.score) || a.id.localeCompare(b.id)
  );
  const counterNodes = [...counterMap.values()].sort(
    (a, b) => (b.degree - a.degree) || (b.maxProbability - a.maxProbability) || a.id.localeCompare(b.id)
  );

  // Dynamically expand height smoothly as side zones grow so labels never collide
  const maxSideCount = Math.max(teammateNodes.length, counterNodes.length);
  const canvasHeight = maxSideCount > 12
    ? Math.max(height, 780)
    : maxSideCount > 8
      ? Math.max(height, 720)
      : maxSideCount > 5
        ? Math.max(height, 660)
        : height;

  // Assign Center Team coordinates
  const teamCoords = centerPositions(teamNodes.length, width, canvasHeight);
  const anchorById = new Map();
  teamNodes.forEach((node, idx) => {
    node.x = teamCoords[idx].x;
    node.y = teamCoords[idx].y;
    anchorById.set(node.id, node);
  });

  // Left Zone: larger area (6% - 40% of width) with freer organic placement
  layoutOrganicZone(
    teammateNodes,
    anchorById,
    { minX: width * 0.065, maxX: width * 0.395, minY: 96, maxY: canvasHeight - 78 },
    'left'
  );

  // Right Zone: counters (71.5% - 93.5% of width)
  layoutOrganicZone(
    counterNodes,
    anchorById,
    { minX: width * 0.715, maxX: width * 0.935, minY: 96, maxY: canvasHeight - 78 },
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

export function curvedEdgePath(source, target, kind) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  if (kind === 'team') {
    const mx = (source.x + target.x) / 2;
    const my = (source.y + target.y) / 2;
    const dist = Math.hypot(dx, dy) || 1;
    // Slight arc so parallel team chords never stack on top of each other
    const bend = Math.min(26, dist * 0.12);
    const nx = -dy / dist;
    const ny = dx / dist;
    return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} Q ${(mx + nx * bend).toFixed(1)} ${(my + ny * bend).toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
  }
  // Smooth S-curve cubic Bézier between center team and left/right zones
  const c1x = source.x + dx * 0.42;
  const c2x = target.x - dx * 0.36;
  return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} C ${c1x.toFixed(1)} ${source.y.toFixed(1)}, ${c2x.toFixed(1)} ${target.y.toFixed(1)}, ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
}
