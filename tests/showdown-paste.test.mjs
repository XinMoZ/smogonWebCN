import test from 'node:test';
import assert from 'node:assert/strict';
import { formatShowdownTeam, parseShowdownTeam } from '../src/showdown-paste.mjs';

const catalog = [
  { id: 'corviknight', en: 'Corviknight', zh: '钢铠鸦' },
  { id: 'gholdengo', en: 'Gholdengo', zh: '赛富豪' },
  { id: 'landorustherian', en: 'Landorus-Therian', zh: '土地云（灵兽形态）' },
  { id: 'greattusk', en: 'Great Tusk', zh: '雄伟牙' }
];

const lookup = new Map(catalog.map(item => [item.id, item]));

test('exports valid Showdown paste text using top snapshot sets and skips placeholder values', () => {
  const details = new Map([
    ['corviknight', {
      items: [{ name: 'Rocky Helmet', share: 0.6 }],
      abilities: [{ name: 'Pressure', share: 0.7 }],
      teraTypes: [{ name: 'Dragon', share: 0.4 }],
      spreads: [{ name: 'Impish:252/0/252/0/4/0', share: 0.5 }],
      moves: [
        { name: 'Body Press', share: 0.8 },
        { name: 'Roost', share: 0.9 },
        { name: 'U-turn', share: 0.7 },
        { name: 'Defog', share: 0.6 },
        { name: 'Brave Bird', share: 0.3 }
      ]
    }],
    ['gholdengo', {
      items: [{ name: 'None', share: 1 }],
      abilities: [{ name: 'noability', share: 1 }],
      teraTypes: [{ name: 'nothing', share: 1 }],
      spreads: [{ name: 'Hardy:252/252/252/252/252/252', share: 1 }],
      moves: [{ name: 'Make It Rain', share: 0.9 }]
    }]
  ]);

  const paste = formatShowdownTeam(['corviknight', 'gholdengo'], details, lookup);
  assert.ok(paste.includes('Corviknight @ Rocky Helmet'));
  assert.ok(paste.includes('Ability: Pressure'));
  assert.ok(paste.includes('Tera Type: Dragon'));
  assert.ok(paste.includes('EVs: 252 HP / 252 Def / 4 SpD'));
  assert.ok(paste.includes('Impish Nature'));
  assert.ok(paste.includes('- Defog'));
  assert.ok(!paste.includes('Brave Bird'), 'exports at most 4 moves');
  assert.ok(!paste.includes('noability'));
  assert.ok(!paste.includes('Tera Type: nothing'));
});

test('parses Showdown paste with nicknames, gender markers, items, and Chinese names', () => {
  const sample = `
Birb (Corviknight) (M) @ Rocky Helmet
Ability: Pressure
- Roost

Gholdengo @ Air Balloon
Ability: Good as Gold

土地云（灵兽形态） @ Choice Scarf
Ability: Intimidate

UnknownMon @ Leftovers
`;

  const { teamIds, unmatched } = parseShowdownTeam(sample, catalog, 6);
  assert.deepEqual(teamIds, ['corviknight', 'gholdengo', 'landorustherian']);
  assert.deepEqual(unmatched, ['UnknownMon']);
});
