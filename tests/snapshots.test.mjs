import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSeries, availableSeries, availableMonths, availableFormats, retainSnapshots, formatLabel } from '../src/snapshots.mjs';

test('Champions has a separate series including historical upstream spelling',()=>{
  for(const id of ['gen9championsou','gen9championsuu','gen9champoinsou','championsou']) assert.equal(formatSeries(id),'champions');
  assert.equal(formatSeries('gen9ou'),'gen9');
  assert.equal(formatLabel('gen9championsou','[Gen 9 Champions] OU'),'Champions OU');
  assert.equal(formatLabel('gen9championsou','[Gen 9] Champions OU'),'Champions OU');
});
test('numeric format names do not become fake generations',()=>{
  assert.equal(formatSeries('gen9350cup'),'gen9');
  assert.deepEqual(availableSeries([{month:'2026-04',format:'gen9350cup'},{month:'2026-04',format:'gen9ou'}]),['gen9']);
});
test('retain four Champions months and one other month without mixing series',()=>{
  const months=Array.from({length:14},(_,i)=>new Date(Date.UTC(2025,i,1)).toISOString().slice(0,7));
  const rows=months.flatMap(month=>['gen9ou','gen9championsou','gen9championsuu'].map(format=>({month,format,rating:1630})));
  const kept=retainSnapshots(rows,months);
  assert.equal(kept.filter(row=>row.format==='gen9ou').length,1);
  assert.equal(availableMonths(kept,'champions').length,4);
  assert.deepEqual(availableSeries(kept),['champions','gen9']);
  assert.deepEqual(availableFormats(kept,months.at(-1),'champions'),['gen9championsou','gen9championsuu']);
  const short=retainSnapshots(rows.slice(-9),months);
  assert.equal(short.filter(row=>formatSeries(row.format)==='champions').length,6);
});
