import test from 'node:test';
import assert from 'node:assert/strict';
import { search, toId } from '../src/search.mjs';
import { convert } from '../scripts/import-stats.mjs';
import { readFile } from 'node:fs/promises';
const entry = {id:'gholdengo',en:'Gholdengo',zh:'赛富豪',pinyin:'sai fu hao',initials:'sfh'};
test('中文、英文、全拼、空格拼音与首字母统一检索',()=>{
  for(const query of ['赛富豪','赛富','Gholdengo','GHOLD','saifuhao','sai fu hao','sfh']) assert.equal(search([entry],query)[0]?.id,'gholdengo');
  assert.deepEqual(search([entry],'不存在'),[]);
  assert.equal(toId('Landorus-Therian'),'landorustherian');
});
test('统计使用加权分母，招式无需归一化为合计 100%',()=>{
  const result=convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':1000,Abilities:{'Good as Gold':80},Moves:{'Make It Rain':72,'Shadow Ball':64},Items:{Leftovers:40},'Checks and Counters':{Dragapult:{n:12,p:.4,d:.02}}}}},[entry]);
  assert.equal(result.pokemon[0].zh,'赛富豪');
  assert.equal(result.details.gholdengo.moves[0].share,.9);
  assert.equal(result.details.gholdengo.counters[0].probability,.4);
  assert.equal(result.details.gholdengo.counters[0].encounters,12);
});
test('拒绝缺少加权计数的统计，不用原始样本数代替',()=>{
  assert.throws(()=>convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':100}}}),/加权/);
});
test('真实 2026-08 OU 样本与官方 moveset 百分比一致',async()=>{
  const raw=JSON.parse(await readFile(new URL('./fixtures/gholdengo-2026-08.json',import.meta.url),'utf8'));
  const result=convert(raw,[entry]);
  assert.equal(result.pokemon[0].usage,.2837898);
  assert.equal((result.details.gholdengo.items[0].share*100).toFixed(3),'40.088');
  assert.equal((result.details.gholdengo.moves[0].share*100).toFixed(3),'86.708');
  assert.equal(result.details.gholdengo.counters[0].probability,raw.data.Gholdengo['Checks and Counters'].Gliscor.p);
});
test('拒绝不合理的克制统计数值',()=>{
  assert.throws(()=>convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':100,Abilities:{goodasgold:80},'Checks and Counters':{Gliscor:[1,2,3]}}}}),/克制/);
});
test('历史月份的三元数组按 n/p/d 解析，不能误当作 score/KO/switch',()=>{
  const result=convert({info:{},data:{Corviknight:{usage:.2,'Raw count':2000,Abilities:{pressure:100},'Checks and Counters':{'Great Tusk':[1904,.45903361344537813,.01142020533535215]}}}});
  assert.equal(result.details.corviknight.counters[0].encounters,1904);
  assert.equal(result.details.corviknight.counters[0].probability,.45903361344537813);
});
