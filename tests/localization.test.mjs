import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {search} from '../src/search.mjs';
import {availableFormats,availableRatings,detailBucket} from '../src/snapshots.mjs';
import {parseFormats,isSixSingles} from '../scripts/format-catalog.mjs';
import {convert} from '../scripts/import-stats.mjs';
import {renderRows,configureNames} from '../src/render.mjs';

const catalog=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url),'utf8'));
configureNames(catalog);
test('完整词典支持宝可梦及对战实体的中文、英文、全拼与首字母',()=>{
  for(const [kind,id,queries] of [
    ['pokemon','gholdengo',['赛富豪','Gholdengo','sai fu hao','saifuhao','sfh']],
    ['pokemon','landorustherian',['土地云','tudiyun','tdy','土地云（灵兽形态）']],
    ['move','stealthrock',['隐形岩','Stealth Rock','yinxingyan','yxy']],
    ['item','heavydutyboots',['厚底靴','Heavy-Duty Boots','houdixue','hdx']],
    ['ability','regenerator',['再生力','Regenerator','zaishengli','zsl']]
  ])for(const query of queries)assert.ok(search(catalog[kind],query).some(entry=>entry.id===id),`${kind}/${query}`);
});
test('每个中文条目都有拼音，形态不会并入基础物种 ID',()=>{
  for(const rows of Object.values(catalog))for(const entry of rows)if(entry.zh && /\p{Script=Han}/u.test(entry.zh)){assert.ok(entry.pinyin);assert.ok(entry.initials);}
  const forms=catalog.pokemon.filter(entry=>['landorus','landorustherian'].includes(entry.id));
  assert.equal(forms.length,2);assert.notEqual(forms[0].zh,forms[1].zh);
});
test('按月份和分级只提供实际 cutoff，不产生无效组合',()=>{
  const snapshots=[{month:'2026-08',format:'gen9ou',rating:1695},{month:'2026-08',format:'gen9uu',rating:1630},{month:'2026-07',format:'gen8ou',rating:1760}];
  assert.deepEqual(availableFormats(snapshots,'2026-08'),['gen9ou','gen9uu']);
  assert.deepEqual(availableRatings(snapshots,'2026-08','gen9uu'),[1630]);
  assert.ok(detailBucket('gholdengo')>=0&&detailBucket('gholdengo')<8);
});
test('排除双打和选三规则，保留继承的 6v6 单打',()=>{
  const source='\t{\n\t\tname: "[Gen 9] OU",\n\t\truleset: ["Standard"],\n\t},\n\t{\n\t\tname: "[Gen 9] UU",\n\t\truleset: ["[Gen 9] OU"],\n\t},\n\t{\n\t\tname: "[Gen 9] Test",\n\t\truleset: ["Picked Team Size = 3"],\n\t},';
  const formats=parseFormats(source);
  assert.ok(isSixSingles('gen9uu',formats));
  assert.equal(isSixSingles('gen9test',formats),false);
  assert.equal(isSixSingles('gen9doublesou',formats),false);
  assert.equal(isSixSingles('gen9bssregi',formats),false);
});
test('实体类型避免同 ID 覆盖，并翻译性格和 EV',()=>{
  const result=convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':100,Abilities:{goodasgold:80},Items:{choicescarf:40},Spreads:{'Timid:0/0/0/252/4/252':40}}}},Object.values(catalog).flat());
  assert.equal(result.details.gholdengo.items[0].zh,'讲究围巾');
  assert.equal(result.details.gholdengo.spreads[0].zh,'胆小：0/0/0/252/4/252');
});
test('Showdown Z晶石、大葱与觉醒力量变体关联 API 中文名',()=>{
  const result=convert({info:{},data:{Gholdengo:{usage:.2,'Raw count':100,Abilities:{goodasgold:80},Items:{ghostiumz:30,leek:20,roseliberry:10},Moves:{hiddenpowerice:40,'':80}}}},Object.values(catalog).flat());
  assert.equal(result.details.gholdengo.items[0].zh,'幽灵Ｚ');
  assert.equal(result.details.gholdengo.items[1].zh,'大葱');
  assert.equal(result.details.gholdengo.items[2].zh,'洛玫果');
  assert.equal(result.details.gholdengo.moves[0].zh,'空招式位（按空位计数）');
  assert.equal(result.details.gholdengo.moves[1].zh,'觉醒力量（冰）');
});
test('零加权条目跳过并记录，不能除以零',()=>{
  const result=convert({info:{},data:{Pikachu:{usage:0,'Raw count':1,Abilities:{static:0}}}});
  assert.equal(result.pokemon.length,0);assert.equal(result.skipped[0].id,'pikachu');
});
test('详情保留全量配置，前八项外使用可展开内容且名称转义',()=>{
  const html=renderRows(Array.from({length:10},()=>({name:'<script>',share:.1})));
  assert.ok(html.includes('<details>'));assert.ok(html.includes('展开其他 2 项'));assert.ok(!html.includes('<script>'));
  assert.ok(renderRows([{name:'noability',share:1}]).includes('无特性'));
  const legacy=renderRows([{name:'Hardy:0/252/252/252/252/252',zh:'勤奋：0/252/252/252/252/252',share:1}],{legacySpreads:true});
  assert.ok(legacy.includes('努力值'));assert.ok(!legacy.includes('勤奋'));assert.ok(!legacy.includes('Hardy'));
});
test('跨类别标识可翻译，但必须标注 API 类别并保留统计槽位',()=>{
  const html=renderRows([{name:'faketears',share:1}],{kind:'ability'});
  assert.ok(html.includes('假哭'));assert.ok(html.includes('招式标识'));
  const normal=renderRows([{name:'metronome',share:1}],{kind:'item'});
  assert.ok(normal.includes('节拍器'));assert.ok(!normal.includes('招式标识'));
});
