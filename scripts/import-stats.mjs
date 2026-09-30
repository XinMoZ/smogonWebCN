import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { toId } from '../src/search.mjs';

export function convert(raw, names = []) {
  if (!raw.data || typeof raw.data !== 'object' || !raw.info) throw Error('需要 Smogon chaos JSON（info + data）。');
  const dictionary = new Map();
  for(const entry of names) for(const id of [entry.id,toId(entry.en)]) {
    const key=`${entry.kind || 'pokemon'}:${id}`;
    if(!dictionary.has(key) || (!dictionary.get(key).zh && entry.zh)) dictionary.set(key,entry);
  }
  const get = (kind,name) => dictionary.get(`${kind}:${toId(name)}`);
  const details = {};
  const skipped = [];
  const pokemon = Object.entries(raw.data).map(([en, stats]) => {
    const id = toId(en), total = stats['Raw count'];
    if (!id || !Number.isFinite(stats.usage) || !Number.isFinite(total) || total <= 0) throw Error(`无效的统计：${en}`);
    const weighted = stats.Abilities ? Object.values(stats.Abilities).reduce((a,b) => a+b,0) : 0;
    if (!Number.isFinite(weighted) || weighted < 0 || !stats.Abilities) throw Error(`缺少加权特性计数：${en}`);
    if (weighted === 0) { skipped.push({id,reason:'zero weighted observations'}); return null; }
    const rows = key => Object.entries(stats[key] || {}).map(([name,count]) => {
      if (!Number.isFinite(count) || count < 0) throw Error(`无效计数：${en}/${key}/${name}`);
      const kind={Moves:'move',Items:'item',Abilities:'ability','Tera Types':'type',Teammates:'pokemon'}[key];
      const localized = get(kind,name);
      const [nature,evs]=name.split(':');
      const emptyMove=key==='Moves'&&name==='';
      const zh=emptyMove?'空招式位（按空位计数）':key==='Spreads'&&get('nature',nature)?.zh ? `${get('nature',nature).zh}：${evs}` : localized?.zh;
      return { name:emptyMove?'Unused move slots':localized?.en || name, zh, share: count / weighted };
    }).sort((a,b) => b.share - a.share);
    if (details[id]) throw Error(`重复 Showdown ID：${id}`);
    const counters = Object.entries(stats['Checks and Counters'] || {}).map(([name, original]) => {
      // Older monthly chaos files use [n,p,d]; newer files use {n,p,d}.
      const values = Array.isArray(original) && original.length === 3 ? { n:original[0], p:original[1], d:original[2] } : original;
      if (![values.n, values.p, values.d].every(Number.isFinite) || values.n < 0 || values.p < 0 || values.p > 1 || values.d < 0) throw Error(`无效克制统计：${en}/${name}`);
      return { name, zh:get('pokemon',name)?.zh, encounters: values.n, probability: values.p, deviation: values.d };
    }).sort((a,b) => b.probability-a.probability);
    details[id] = { id, moves: rows('Moves'), items: rows('Items'), abilities: rows('Abilities'), spreads: rows('Spreads'), teraTypes: rows('Tera Types'), teammates: rows('Teammates'), counters };
    return { ...get('pokemon',id), id, en, usage: stats.usage };
  }).filter(Boolean).sort((a,b) => b.usage-a.usage).map((entry,index) => ({ ...entry, rank:index+1 }));
  return { pokemon, details, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [input,month,format,rating] = process.argv.slice(2);
  if (!input || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '') || !/^[a-z0-9]+$/.test(format || '') || !/^\d+$/.test(rating || '')) throw Error('用法：node scripts/import-stats.mjs <chaos.json> <YYYY-MM> <format> <rating>');
  const raw = JSON.parse(await readFile(input,'utf8'));
  if (raw.info?.metagame !== format || raw.info?.cutoff !== Number(rating)) throw Error('源文件规则或 cutoff 与导入参数不匹配。');
  const names = JSON.parse(await readFile('public/data/names.json','utf8'));
  const result = convert(raw,names);
  const directory = `/public/stats/${month}/${format}-${rating}`;
  await mkdir(`.${directory}`,{recursive:true});
  const save = (path,value) => writeFile(path,JSON.stringify(value,null,2)+'\n','utf8');
  for (const [id,detail] of Object.entries(result.details)) await save(`.${directory}/${id}.json`,detail);
  await save(`.${directory}/index.json`,{ demo:false, generatedAt:new Date().toISOString(), source:`https://www.smogon.com/stats/${month}/chaos/${format}-${rating}.json`, pokemon:result.pokemon });
  const manifest = JSON.parse(await readFile('public/data/manifest.json','utf8'));
  manifest.snapshots = manifest.snapshots.filter(item => !(item.month===month && item.format===format && String(item.rating)===rating));
  manifest.snapshots.push({ month, format, rating:Number(rating), directory });
  await save('public/data/manifest.json',manifest);
  console.log(`已导入 ${result.pokemon.length} 只宝可梦到 ${directory}`);
}
