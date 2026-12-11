import test from 'node:test';
import assert from 'node:assert/strict';
import * as calc from '@smogon/calc';
import {
  buildPresetFromDetail,
  buildSpeedTiers,
  calcEffectiveSpeed,
  genFromFormat,
  runDamageCalc
} from '../src/calc-engine.mjs';

test('genFromFormat resolves generations and maps Champions to Gen 9', () => {
  assert.equal(genFromFormat('gen9ou'), 9);
  assert.equal(genFromFormat('gen9championsou'), 9);
  assert.equal(genFromFormat('gen3ou'), 3);
  assert.equal(genFromFormat('gen1ou'), 1);
});

test('calcEffectiveSpeed computes accurate Lv.100 speed with modifiers', () => {
  // Gholdengo base 84 Spe: 252+ Lv.100 = 293; Choice Scarf = floor(293 * 1.5) = 439
  const base = calcEffectiveSpeed({
    calc,
    genNum: 9,
    speciesName: 'Gholdengo',
    level: 100,
    iv: 31,
    ev: 252,
    natureMod: 1.1
  });
  assert.equal(base.baseSpe, 84);
  assert.equal(base.rawSpe, 293);
  assert.equal(base.effectiveSpe, 293);

  const scarfed = calcEffectiveSpeed({
    calc,
    genNum: 9,
    speciesName: 'Gholdengo',
    level: 100,
    iv: 31,
    ev: 252,
    natureMod: 1.1,
    scarf: true
  });
  assert.equal(scarfed.effectiveSpe, 439);

  const tailwindPar = calcEffectiveSpeed({
    calc,
    genNum: 9,
    speciesName: 'Gholdengo',
    level: 100,
    iv: 31,
    ev: 252,
    natureMod: 1.1,
    tailwind: true,
    paralyzed: true
  });
  assert.equal(tailwindPar.effectiveSpe, 293);
});

test('buildSpeedTiers ranks metagame benchmarks and labels faster/tie/slower accurately', () => {
  const entries = [
    { id: 'dragapult', en: 'Dragapult', zh: '多龙巴鲁托', usage: 0.3, rank: 1 },
    { id: 'gholdengo', en: 'Gholdengo', zh: '赛富豪', usage: 0.28, rank: 2 },
    { id: 'corviknight', en: 'Corviknight', zh: '钢铠鸦', usage: 0.25, rank: 3 }
  ];
  const lookup = new Map(entries.map(e => [e.id, e]));
  const rows = buildSpeedTiers({
    calc,
    genNum: 9,
    userSpeed: 293, // 252+ Gholdengo
    snapshotEntries: entries,
    pokemonLookup: lookup,
    modes: ['maxPlus', 'zero']
  });

  const dragapultMax = rows.find(r => r.id === 'dragapult' && r.modeId === 'maxPlus');
  const gholdengoMax = rows.find(r => r.id === 'gholdengo' && r.modeId === 'maxPlus');
  const corvZero = rows.find(r => r.id === 'corviknight' && r.modeId === 'zero');

  assert.equal(dragapultMax.relation, 'faster');
  assert.equal(gholdengoMax.relation, 'tie');
  assert.equal(corvZero.relation, 'slower');
  assert.ok(rows[0].speed >= rows.at(-1).speed);
});

test('runDamageCalc computes official Smogon damage ranges, Chinese KO text, and field modifiers', () => {
  const attacker = buildPresetFromDetail(calc, 9, { id: 'gholdengo', en: 'Gholdengo' }, {
    items: [{ name: 'Choice Specs', share: 0.5 }],
    abilities: [{ name: 'Good as Gold', share: 1 }],
    spreads: [{ name: 'Timid:0/0/0/252/4/252', share: 0.5 }],
    moves: [{ name: 'Shadow Ball', share: 0.9 }]
  });
  const defender = buildPresetFromDetail(calc, 9, { id: 'corviknight', en: 'Corviknight' }, {
    items: [{ name: 'Rocky Helmet', share: 0.5 }],
    abilities: [{ name: 'Pressure', share: 1 }],
    spreads: [{ name: 'Impish:252/0/252/0/0/0', share: 0.5 }],
    moves: [{ name: 'Roost', share: 0.9 }]
  });

  const normal = runDamageCalc({
    calc,
    genNum: 9,
    attacker,
    defender,
    moveName: 'Shadow Ball'
  });
  assert.equal(normal.error, null);
  assert.equal(normal.min, 229);
  assert.equal(normal.max, 270);
  assert.ok(normal.koZh.includes('确定') && normal.koZh.includes('2HKO'));
  assert.equal(normal.rolls.length, 16);

  const behindScreen = runDamageCalc({
    calc,
    genNum: 9,
    attacker,
    defender,
    moveName: 'Shadow Ball',
    field: { lightScreen: true }
  });
  assert.ok(behindScreen.max < normal.min, 'Light Screen cuts special damage in half');
});
