import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { toId } from '../src/search.mjs';

export function convert(raw, names = []) {
  if (!raw.data || typeof raw.data !== 'object' || !raw.info) throw Error('需要 Smogon chaos JSON（info + data）。');
  const dictionary = new Map(names.map(entry => [entry.id, entry]));
  const details = {};
  const pokemon = Object.entries(raw.data).map(([en, stats]) => {
    const id = toId(en), total = stats['Raw count'];
    if (!id || !Number.isFinite(stats.usage) || !Number.isFinite(total) || total <= 0) throw Error(`无效的统计：${en}`);
    const weighted = stats.Abilities ? Object.values(stats.Abilities).reduce((a,b) => a+b,0) : 0;
    if (!Number.isFinite(weighted) || weighted <= 0) throw Error(`缺少加权特性计数：${en}`);
    const rows = key => Object.entries(stats[key] || {}).map(([name,count]) => {
      if (!Number.isFinite(count) || count < 0) throw Error(`无效计数：${en}/${key}/${name}`);
      const localized = dictionary.get(toId(name));
      return { name, zh: localized?.zh, share: count / weighted };
    }).sort((a,b) => b.share - a.share);
    if (details[id]) throw Error(`重复 Showdown ID：${id}`);
    const counters = Object.entries(stats['Checks and Counters'] || {}).map(([name, values]) => {
      if (![values.n, values.p, values.d].every(Number.isFinite) || values.n < 0 || values.p < 0 || values.p > 1 || values.d < 0) throw Error(`无效克制统计：${en}/${name}`);
      return { name, encounters: values.n, probability: values.p, deviation: values.d };
    }).sort((a,b) => b.probability-a.probability);
    details[id] = { id, moves: rows('Moves'), items: rows('Items'), abilities: rows('Abilities'), spreads: rows('Spreads'), teraTypes: rows('Tera Types'), teammates: rows('Teammates'), counters };
    return { ...dictionary.get(id), id, en, usage: stats.usage };
  }).sort((a,b) => b.usage-a.usage).map((entry,index) => ({ ...entry, rank:index+1 }));
  return { pokemon, details };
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
