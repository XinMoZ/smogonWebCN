import { isMain } from './cli.mjs';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fetchJSON, cachedFetch } from './network.mjs';
import { toId } from '../src/search.mjs';
import { battleTranslations, translateBattle } from './battle-translations.mjs';

const endpoint='https://graphql.pokeapi.co/v1beta2';
const clean=text=>String(text||'').replace(/\s+/g,' ').trim();
const unavailable=text=>/无法使用这个招式|无法使用。|忘记这个招式|can.t be used|recommended that this move is forgotten/i.test(text);
export function selectFlavor(rows,{allowLegends=false}={}) {
  return [...rows].filter(row=>clean(row.flavor_text)&&!unavailable(row.flavor_text)&&(allowLegends||!/^legends-/.test(row.versiongroup?.name||'')))
    .sort((a,b)=>(a.language_id===12?0:1)-(b.language_id===12?0:1)||b.version_group_id-a.version_group_id)[0];
}
// Parse data literals only. Never evaluate downloaded JavaScript/TypeScript.
export function parseDescriptions(source) {
  const result={};
  for(const match of source.matchAll(/^\t(?:"([^"]+)"|([a-z0-9]+)):\s*\{\r?\n([\s\S]*?)^\t\},/gm)) {
    const fields={};
    for(const field of match[3].matchAll(/^\t\t(desc|shortDesc):\s*("(?:\\.|[^"\\])*")/gm)) {
      try {fields[field[1]]=JSON.parse(field[2]);} catch {}
    }
    if(fields.desc||fields.shortDesc) result[match[1]||match[2]]=fields;
  }
  return result;
}
export async function syncEffects() {
  const catalog=JSON.parse(await readFile('public/data/catalog.json','utf8'));
  const effects={schemaVersion:1,generatedAt:new Date().toISOString(),move:{},item:{},ability:{}};
  const translations=await battleTranslations();
  const moves=await fetchJSON('https://play.pokemonshowdown.com/data/moves.json',{refresh:true});
  const coverage={};
  for(const kind of ['move','item','ability']) {
    const table=`${kind}flavortext`;
    const query=`{ ${table}(where:{language_id:{_in:[9,12]}},order_by:{version_group_id:desc}) { flavor_text language_id version_group_id ${kind}{name} versiongroup{name} } }`;
    const rows=(await fetchJSON(endpoint,{query,refresh:true})).data[table];
    const descriptions=parseDescriptions(await cachedFetch(`https://raw.githubusercontent.com/smogon/pokemon-showdown/master/data/text/${kind==='ability'?'abilities':kind+'s'}.ts`,{refresh:true}));
    const grouped=new Map();
    for(const row of rows) {
      const id=toId(row[kind].name);
      if(!grouped.has(id)) grouped.set(id,[]);
      grouped.get(id).push(row);
    }
    const fallback=new Map();
    if(kind==='ability') {
      const query='{ abilityeffecttext(where:{language_id:{_eq:9}}) { ability{name} effect short_effect } }';
      for(const row of (await fetchJSON(endpoint,{query,refresh:true})).data.abilityeffecttext) fallback.set(toId(row.ability.name),row.short_effect||row.effect);
    }
    if(kind==='move') {
      const query='{ move { name move_effect_chance moveeffect { moveeffecteffecttexts(where:{language_id:{_eq:9}}) { effect short_effect } } } }';
      for(const row of (await fetchJSON(endpoint,{query,refresh:true})).data.move) {
        const effect=row.moveeffect?.moveeffecteffecttexts[0];
        if(effect) fallback.set(toId(row.name),(effect.short_effect||effect.effect).replace(/\$effect_chance/g,String(row.move_effect_chance??'—')));
      }
    }
    for(const entry of catalog[kind]) {
      const variant=kind==='move'&&entry.id.startsWith('hiddenpower')&&entry.id!=='hiddenpower';
      const id=variant?'hiddenpower':entry.id;
      const flavor=selectFlavor(grouped.get(id)||[])||(kind==='item'?selectFlavor(grouped.get(id)||[],{allowLegends:true}):undefined);
      const showdown=descriptions[entry.id]||descriptions[toId(entry.en)]||descriptions[id];
      const value={};
      if(flavor) Object.assign(value,{text:clean(flavor.flavor_text),language:flavor.language_id===12?'zh-Hans':'en',version:flavor.versiongroup.name,versionGroupId:flavor.version_group_id,source:endpoint});
      if(showdown) value.battleText=showdown.desc||showdown.shortDesc;
      if(showdown) Object.assign(value,translateBattle(translations,showdown));
      if(value.battleText) value.battleSource=`https://github.com/smogon/pokemon-showdown/blob/master/data/text/${kind==='ability'?'abilities':kind+'s'}.ts`;
      else if(fallback.has(id)) {value.battleText=clean(fallback.get(id)).replace(/\[([^\]]+)\]\{[^}]+\}/g,'$1');value.battleSource=endpoint;}
      if(variant) value.variantNote='觉醒力量的指定属性变体；威力与可用性随世代规则变化。';
      if(kind==='move') {
        const move=moves[entry.id]||moves[id];
        if(move) value.move={type:move.type,category:move.category,power:move.basePower,accuracy:move.accuracy,pp:move.pp,priority:move.priority};
      }
      if(['nothing','noability'].includes(entry.id)) Object.assign(value,{text:kind==='item'?'没有携带道具。':kind==='ability'?'不具有特性。':'没有招式。',language:'zh-Hans',source:'local'});
      effects[kind][entry.id]=value;
    }
    coverage[kind]={total:catalog[kind].length,chinese:Object.values(effects[kind]).filter(row=>row.language==='zh-Hans').length,smogonChinese:Object.values(effects[kind]).filter(row=>row.battleTextZh).length,smogonChineseFull:Object.values(effects[kind]).filter(row=>row.battleTranslationKind==='full').length,described:Object.values(effects[kind]).filter(row=>row.text||row.battleText).length,missing:catalog[kind].filter(row=>!effects[kind][row.id].text&&!effects[kind][row.id].battleText).map(row=>row.id)};
  }
  await writeFile('public/data/effects.json.tmp',JSON.stringify(effects)+'\n','utf8');
  await rename('public/data/effects.json.tmp','public/data/effects.json');
  await writeFile('public/data/effects-report.json',JSON.stringify({generatedAt:effects.generatedAt,coverage},null,2)+'\n','utf8');
  console.log(JSON.stringify(coverage));
}
if(isMain(import.meta.url)) await syncEffects();
