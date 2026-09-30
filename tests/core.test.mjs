import test from 'node:test';
import assert from 'node:assert/strict';
import { search, toId } from '../src/search.mjs';
import { convert } from '../scripts/import-stats.mjs';
const entry = {id:'gholdengo',en:'Gholdengo',zh:'赛富豪',pinyin:'sai fu hao',initials:'sfh'};
test('中文、英文、全拼、空格拼音与首字母统一检索',()=>{
  for(const query of ['赛富豪','赛富','Gholdengo','GHOLD','saifuhao','sai fu hao','sfh']) assert.equal(search([entry],query)[0]?.id,'gholdengo');
  assert.deepEqual(search([entry],'不存在'),[]);
  assert.equal(toId('Landorus-Therian'),'landorustherian');
});
test('统计使用加权分母，招式无需归一化为合计 100%',()=>{
  const result=convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':1000,Abilities:{'Good as Gold':80},Moves:{'Make It Rain':72,'Shadow Ball':64},Items:{Leftovers:40},'Checks and Counters':{Dragapult:[12,.1,.02,.3,.4]}}}},[entry]);
  assert.equal(result.pokemon[0].zh,'赛富豪');
  assert.equal(result.details.gholdengo.moves[0].share,.9);
  assert.equal(result.details.gholdengo.counters[0].ko,.3);
});
test('拒绝缺少加权计数的统计，不用原始样本数代替',()=>{
  assert.throws(()=>convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':100}}}),/加权/);
});
