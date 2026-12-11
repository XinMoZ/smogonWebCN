import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFlavor, parseDescriptions } from '../scripts/sync-effects.mjs';
import { renderGlossary } from '../src/glossary.mjs';
import { parseTranslationPairs, translateBattle } from '../scripts/battle-translations.mjs';

test('effect text prefers Chinese and keeps a meaningful older description for removed moves',()=>{
  const rows=[{flavor_text:'无法使用这个招式。',language_id:12,version_group_id:25},{flavor_text:'有效的旧版效果。',language_id:12,version_group_id:17},{flavor_text:'English',language_id:9,version_group_id:26}];
  rows.push({flavor_text:'即时战斗说明',language_id:12,version_group_id:30,versiongroup:{name:'legends-za'}});
  assert.equal(selectFlavor(rows).flavor_text,'有效的旧版效果。');
});
test('Showdown text parser reads data without executing code or confusing generation overrides',()=>{
  const text='\tabsorb: {\n\t\tname: "Absorb",\n\t\tdesc: "Recover half.",\n\t\tgen1: {\n\t\t\tdesc: "Old text.",\n\t\t},\n\t},';
  assert.equal(parseDescriptions(text).absorb.desc,'Recover half.');
});
test('glossary shows effects and mechanics without exposing search index fields',()=>{
  const html=renderGlossary({en:'Test',zh:'测试',pinyin:'ceshi',initials:'cs'},{text:'对手<受伤>',language:'zh-Hans',source:'api',version:'scarlet-violet',move:{type:'Rock',category:'Status',power:0,accuracy:true,pp:20,priority:0}});
  assert.ok(html.includes('对手&lt;受伤&gt;'));assert.ok(html.includes('效果说明'));assert.ok(html.includes('属性：岩石'));
  assert.ok(!html.includes('ceshi'));assert.ok(!html.includes('拼音：'));assert.ok(!html.includes('首字母：'));
  assert.ok(renderGlossary({en:'Unknown'}).includes('尚未收录'));
});
test('Smogon translations require exact original text and label summaries',()=>{
  const dictionary=parseTranslationPairs('"Restore 1/3 HP.": "回复 1/3 HP。",\n"No effect.": "没有效果。",\n"unsafe": evil()');
  assert.equal(dictionary.size,2);
  const full=translateBattle(dictionary,{desc:'Restore 1/3 HP.'});assert.equal(full.battleTranslationKind,'full');
  const summary=translateBattle(dictionary,{desc:'Long new text.',shortDesc:'Restore 1/3 HP.'});assert.equal(summary.battleTranslationKind,'summary');
  assert.deepEqual(translateBattle(dictionary,{desc:'Changed upstream text.'}),{});
  assert.ok(renderGlossary({en:'Test'},{...summary,text:'游戏说明',battleText:'Long new text.'}).includes('中文摘要'));
});
