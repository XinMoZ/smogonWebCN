import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TEAM_SIZE,
  buildTeamGraph,
  curvedEdgePath,
  spriteSlug,
  spriteUrls
} from '../src/team-graph.mjs';

const lookup = new Map([
  ['corviknight', { id: 'corviknight', en: 'Corviknight', zh: '钢铠鸦', usage: 0.44 }],
  ['gholdengo', { id: 'gholdengo', en: 'Gholdengo', zh: '赛富豪', usage: 0.35 }],
  ['greattusk', { id: 'greattusk', en: 'Great Tusk', zh: '雄伟牙', usage: 0.31 }],
  ['dragapult', { id: 'dragapult', en: 'Dragapult', zh: '多龙巴鲁托', usage: 0.28 }],
  ['gliscor', { id: 'gliscor', en: 'Gliscor', zh: '天蝎王', usage: 0.25 }],
  ['slowkinggalar', { id: 'slowkinggalar', en: 'Slowking-Galar', zh: '呆呆王（伽勒尔）', usage: 0.22 }],
  ['kingambit', { id: 'kingambit', en: 'Kingambit', zh: '仆刀将军', usage: 0.21 }],
  ['heatran', { id: 'heatran', en: 'Heatran', zh: '席多蓝恩', usage: 0.19 }],
  ['zapdos', { id: 'zapdos', en: 'Zapdos', zh: '闪电鸟', usage: 0.18 }]
]);

const details = new Map([
  ['corviknight', {
    teammates: [
      { name: 'Gholdengo', share: 0.40 },
      { name: 'Great Tusk', share: 0.32 },
      { name: 'Dragapult', share: 0.28 },
      { name: 'Gliscor', share: 0.24 },
      { name: 'Slowking-Galar', share: 0.20 },
      { name: 'Kingambit', share: 0.15 } // 6th teammate: must not be backfilled
    ],
    counters: [
      { name: 'Heatran', probability: 0.72, deviation: 0.04, encounters: 80 },
      { name: 'Zapdos', probability: 0.65, deviation: 0.05, encounters: 60 }
    ]
  }],
  ['gholdengo', {
    teammates: [
      { name: 'Corviknight', share: 0.38 },
      { name: 'Great Tusk', share: 0.36 },
      { name: 'Kingambit', share: 0.25 }
    ],
    counters: [
      { name: 'Gliscor', probability: 0.68, deviation: 0.03, encounters: 95 },
      { name: 'Heatran', probability: 0.61, deviation: 0.04, encounters: 70 }
    ]
  }]
]);

test('single selected pokemon shows top 5 teammates on left and counters on right', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight'],
    detailsById: details,
    pokemonLookup: lookup
  });

  assert.equal(graph.teamNodes.length, 1);
  assert.equal(graph.teammateNodes.length, 5);
  assert.ok(!graph.teammateNodes.some(n => n.id === 'kingambit'), '6th teammate should not be included');
  assert.equal(graph.counterNodes.length, 2);

  const centerX = graph.teamNodes[0].x;
  assert.ok(graph.teammateNodes.every(n => n.x < centerX), 'teammates sit in left zone');
  assert.ok(graph.counterNodes.every(n => n.x > centerX), 'counters sit in right zone');
  assert.equal(graph.edges.filter(e => e.kind === 'team').length, 0);
  assert.equal(graph.edges.filter(e => e.kind === 'teammate').length, 5);
  assert.equal(graph.edges.filter(e => e.kind === 'counter').length, 2);
});

test('adding a teammate subtracts it from top 5 without backfilling and deduplicates dual-role nodes', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight', 'gholdengo'],
    detailsById: details,
    pokemonLookup: lookup
  });

  // Solid edge between Corviknight and Gholdengo
  const teamEdges = graph.edges.filter(e => e.kind === 'team');
  assert.equal(teamEdges.length, 1);
  assert.equal(teamEdges[0].weight, 0.40);

  // Corviknight's top 5 minus Gholdengo = 4 (Great Tusk, Dragapult, Gliscor, Slowking-Galar)
  // Gholdengo's top 5 minus Corviknight = 2 (Great Tusk, Kingambit) -> total 5 unique teammates
  assert.equal(graph.teammateNodes.length, 5);
  const tusk = graph.teammateNodes.find(n => n.id === 'greattusk');
  assert.equal(tusk.degree, 2, 'shared teammate should record degree 2');

  // Gliscor is a teammate of Corviknight AND a counter to Gholdengo: must appear once (no duplicate node)
  const gliscorNodes = graph.nodes.filter(n => n.id === 'gliscor');
  assert.equal(gliscorNodes.length, 1);
  assert.equal(gliscorNodes[0].role, 'teammate');
  assert.equal(gliscorNodes[0].isDualThreat, true);
  assert.ok(graph.edges.some(e => e.kind === 'counter' && e.source === 'gholdengo' && e.target === 'gliscor'));

  // Heatran counters both team members
  const heatran = graph.counterNodes.find(n => n.id === 'heatran');
  assert.equal(heatran.degree, 2);
});

test('caps team size at 6 and builds valid SVG curve paths', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight', 'gholdengo', 'greattusk', 'dragapult', 'gliscor', 'slowkinggalar', 'kingambit'],
    detailsById: details,
    pokemonLookup: lookup
  });
  assert.equal(graph.teamNodes.length, MAX_TEAM_SIZE);
  const pathTeam = curvedEdgePath(graph.teamNodes[0], graph.teamNodes[1], 'team');
  const pathMate = curvedEdgePath(graph.teamNodes[0], { x: 200, y: 300 }, 'teammate');
  assert.ok(pathTeam.startsWith('M ') && pathTeam.includes(' Q '));
  assert.ok(pathMate.startsWith('M ') && pathMate.includes(' C '));
});

test('sprite slugs handle forms, spaces, and hyphenated species accurately', () => {
  assert.equal(spriteSlug({ id: 'landorustherian', en: 'Landorus-Therian' }), 'landorus-therian');
  assert.equal(spriteSlug({ id: 'charizardmegax', en: 'Charizard-Mega-X' }), 'charizard-megax');
  assert.equal(spriteSlug({ id: 'greattusk', en: 'Great Tusk' }), 'greattusk');
  assert.equal(spriteSlug({ id: 'tinglu', en: 'Ting-Lu' }), 'tinglu');
  assert.ok(spriteUrls({ id: 'gholdengo', en: 'Gholdengo' })[0].includes('play.pokemonshowdown.com/sprites/dex/gholdengo.png'));
});
