import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SIDE_NODES,
  MAX_TEAM_SIZE,
  buildTeamGraph,
  computeEdgePaths,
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
  ['clefable', { id: 'clefable', en: 'Clefable', zh: '皮可西', usage: 0.20 }],
  ['primarina', { id: 'primarina', en: 'Primarina', zh: '西狮海壬', usage: 0.19 }],
  ['zamazenta', { id: 'zamazenta', en: 'Zamazenta', zh: '藏玛然特', usage: 0.18 }],
  ['heatran', { id: 'heatran', en: 'Heatran', zh: '席多蓝恩', usage: 0.19 }],
  ['zapdos', { id: 'zapdos', en: 'Zapdos', zh: '闪电鸟', usage: 0.18 }],
  ['volcarona', { id: 'volcarona', en: 'Volcarona', zh: '火神蛾', usage: 0.17 }],
  ['cinderace', { id: 'cinderace', en: 'Cinderace', zh: '闪焰王牌', usage: 0.16 }],
  ['rotomwash', { id: 'rotomwash', en: 'Rotom-Wash', zh: '洛托姆（清洗）', usage: 0.15 }],
  ['moltres', { id: 'moltres', en: 'Moltres', zh: '火焰鸟', usage: 0.14 }],
  ['ceruledge', { id: 'ceruledge', en: 'Ceruledge', zh: '苍炎刃鬼', usage: 0.13 }],
  ['ragingbolt', { id: 'ragingbolt', en: 'Raging Bolt', zh: '猛雷鼓', usage: 0.12 }],
  ['ironmoth', { id: 'ironmoth', en: 'Iron Moth', zh: '铁毒蛾', usage: 0.11 }],
  ['darkrai', { id: 'darkrai', en: 'Darkrai', zh: '达克莱伊', usage: 0.10 }]
]);

const details = new Map([
  ['corviknight', {
    teammates: [
      { name: 'Gholdengo', share: 0.40 },
      { name: 'Great Tusk', share: 0.32 },
      { name: 'Dragapult', share: 0.28 },
      { name: 'Gliscor', share: 0.24 },
      { name: 'Slowking-Galar', share: 0.20 },
      { name: 'Kingambit', share: 0.18 },
      { name: 'Clefable', share: 0.16 },
      { name: 'Primarina', share: 0.14 },
      { name: 'Zamazenta', share: 0.12 } // 9th teammate: capped at 8 total
    ],
    counters: [
      { name: 'Heatran', probability: 0.72, deviation: 0.04, encounters: 80 },
      { name: 'Zapdos', probability: 0.65, deviation: 0.05, encounters: 60 },
      { name: 'Volcarona', probability: 0.64, deviation: 0.04, encounters: 55 },
      { name: 'Cinderace', probability: 0.63, deviation: 0.04, encounters: 52 },
      { name: 'Rotom-Wash', probability: 0.62, deviation: 0.04, encounters: 50 },
      { name: 'Moltres', probability: 0.61, deviation: 0.04, encounters: 48 },
      { name: 'Ceruledge', probability: 0.60, deviation: 0.04, encounters: 46 },
      { name: 'Raging Bolt', probability: 0.59, deviation: 0.04, encounters: 44 },
      { name: 'Iron Moth', probability: 0.58, deviation: 0.04, encounters: 42 },
      { name: 'Darkrai', probability: 0.57, deviation: 0.04, encounters: 40 }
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
  }],
  ['greattusk', {
    teammates: [
      { name: 'Corviknight', share: 0.30 },
      { name: 'Gholdengo', share: 0.29 },
      { name: 'Dragapult', share: 0.22 }
    ],
    counters: [
      { name: 'Moltres', probability: 0.67, deviation: 0.04, encounters: 66 }
    ]
  }]
]);

test('caps teammates and 劣势对手 at 8 total each without a per-member 5 cap', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight'],
    detailsById: details,
    pokemonLookup: lookup
  });

  assert.equal(graph.teamNodes.length, 1);
  assert.equal(graph.teammateNodes.length, MAX_SIDE_NODES);
  assert.equal(graph.counterNodes.length, MAX_SIDE_NODES);
  assert.ok(graph.teammateNodes.some(n => n.id === 'kingambit'), '6th teammate is included up to 8');
  assert.ok(!graph.teammateNodes.some(n => n.id === 'zamazenta'), '9th teammate is capped out');

  const centerX = graph.teamNodes[0].x;
  assert.ok(graph.teammateNodes.every(n => n.x < centerX), 'teammates sit in left zone');
  assert.ok(graph.counterNodes.every(n => n.x > centerX), '劣势对手 sit in right zone');
});

test('selected team aligns in one vertical column and backfills teammates cleanly up to 8', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight', 'gholdengo', 'greattusk'],
    detailsById: details,
    pokemonLookup: lookup
  });

  // Vertical column invariant
  assert.equal(graph.teamNodes.length, 3);
  assert.equal(graph.teamNodes[0].x, graph.teamNodes[1].x);
  assert.equal(graph.teamNodes[1].x, graph.teamNodes[2].x);
  assert.ok(graph.teamNodes[0].y < graph.teamNodes[1].y && graph.teamNodes[1].y < graph.teamNodes[2].y);

  // Adding Gholdengo & Great Tusk removes them from teammates and allows Zamazenta to backfill
  assert.ok(!graph.teammateNodes.some(n => n.id === 'gholdengo' || n.id === 'greattusk'));
  assert.ok(graph.teammateNodes.some(n => n.id === 'zamazenta'), 'teammates backfill without deduction cap');
  assert.ok(graph.teammateNodes.length <= MAX_SIDE_NODES);
  assert.ok(graph.counterNodes.length <= MAX_SIDE_NODES);

  // Gliscor stays deduplicated on the left without orange counter lines stacking over left dashed lines
  const gliscorNodes = graph.nodes.filter(n => n.id === 'gliscor');
  assert.equal(gliscorNodes.length, 1);
  assert.equal(gliscorNodes[0].role, 'teammate');
  assert.ok(!graph.edges.some(e => e.kind === 'counter' && e.target === 'gliscor'));

  // Port-fanned & outer-arc edge routing
  const paths = computeEdgePaths(graph);
  const adjTeamPath = paths.get('team:corviknight-gholdengo');
  const skipTeamPath = paths.get('team:corviknight-greattusk');
  const matePath = paths.get('mate:corviknight->dragapult');
  assert.ok(adjTeamPath.includes(' L '), 'adjacent vertical team edge is a straight segment');
  assert.ok(skipTeamPath.includes(' Q '), 'non-adjacent vertical team edge bows cleanly around intermediate node');
  assert.ok(matePath.includes(' C '), 'side edge uses smooth port-fanned cubic curve');
});

test('caps team size at 6 in a vertical column', () => {
  const graph = buildTeamGraph({
    teamIds: ['corviknight', 'gholdengo', 'greattusk', 'dragapult', 'gliscor', 'slowkinggalar', 'kingambit'],
    detailsById: details,
    pokemonLookup: lookup
  });
  assert.equal(graph.teamNodes.length, MAX_TEAM_SIZE);
  assert.ok(graph.teamNodes.every(n => n.x === graph.teamNodes[0].x));
});

test('sprite slugs handle forms, spaces, and hyphenated species accurately', () => {
  assert.equal(spriteSlug({ id: 'landorustherian', en: 'Landorus-Therian' }), 'landorus-therian');
  assert.equal(spriteSlug({ id: 'charizardmegax', en: 'Charizard-Mega-X' }), 'charizard-megax');
  assert.equal(spriteSlug({ id: 'greattusk', en: 'Great Tusk' }), 'greattusk');
  assert.equal(spriteSlug({ id: 'tinglu', en: 'Ting-Lu' }), 'tinglu');
  assert.ok(spriteUrls({ id: 'gholdengo', en: 'Gholdengo' })[0].includes('play.pokemonshowdown.com/sprites/dex/gholdengo.png'));
});
