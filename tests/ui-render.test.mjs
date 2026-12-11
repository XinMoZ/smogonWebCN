import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { configureNames, renderRows, renderCounters } from '../src/render.mjs';
import { renderGlossary } from '../src/glossary.mjs';

const catalog = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url), 'utf8'));
configureNames(catalog);

test('renders structured nature and EV pills for modern spreads', () => {
  const html = renderRows([{ name: 'Timid:0/0/0/252/4/252', share: 0.35 }], { kind: 'spread' });
  assert.ok(html.includes('胆小'));
  assert.ok(html.includes('252 SpA'));
  assert.ok(html.includes('4 SpD'));
  assert.ok(html.includes('252 Spe'));
  assert.ok(html.includes('0/0/0/252/4/252'));
});

test('renders color-coded type badges and handles nothing tera entries', () => {
  const html = renderRows([
    { name: 'Flying', zh: '飞行', share: 0.42 },
    { name: 'nothing', share: 0.1 }
  ], { kind: 'type' });
  assert.ok(html.includes('type-badge type-flying'));
  assert.ok(html.includes('飞行'));
  assert.ok(html.includes('无太晶'));
});

test('renders clickable pokemon links with circular avatars for teammates and 劣势对手', () => {
  const teammates = renderRows([{ name: 'Gholdengo', zh: '赛富豪', share: 0.31 }], { kind: 'pokemon' });
  assert.ok(teammates.includes('data-pokemon-id="gholdengo"'));
  assert.ok(teammates.includes('poke-avatar'));

  const counters = renderCounters([
    { name: 'Gholdengo', zh: '赛富豪', encounters: 120.5, probability: 0.62, deviation: 0.03 }
  ]);
  assert.ok(counters.includes('data-pokemon-id="gholdengo"'));
  assert.ok(counters.includes('poke-avatar'));
  assert.ok(counters.includes('62.00%'));
  assert.ok(counters.includes('±3.00%'));
  assert.ok(counters.includes('n=120.5'));
  assert.ok(counters.includes('counter-bar'));
});

test('renders move mechanics grid with type, category, and signed priority', () => {
  const html = renderGlossary(
    { id: 'extremespeed', kind: 'move', en: 'Extreme Speed', zh: '神速' },
    {
      text: '以迅雷不及掩耳之势扑向对手。必定能够先制攻击。',
      language: 'zh-Hans',
      source: 'api',
      version: 'scarlet-violet',
      move: { type: 'Normal', category: 'Physical', power: 80, accuracy: 100, pp: 5, priority: 2 }
    }
  );
  assert.ok(html.includes('mechanics-grid'));
  assert.ok(html.includes('type-badge type-normal'));
  assert.ok(html.includes('cat-badge cat-physical'));
  assert.ok(html.includes('+2'));
  assert.ok(html.includes('招式词典'));
});
