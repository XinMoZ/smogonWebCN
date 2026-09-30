import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { detailBucket } from '../src/snapshots.mjs';

const manifest=JSON.parse(await readFile('public/data/manifest.json','utf8'));
const plan=JSON.parse(await readFile('public/data/sync-plan.json','utf8'));
const keys=new Set(manifest.snapshots.map(row=>`${row.month}/${row.format}/${row.rating}`));
for(const row of plan.snapshots)if(!keys.has(`${row.month}/${row.format}/${row.rating}`))throw Error(`缺少快照：${row.source}`);
const coverage={moves:new Map(),items:new Map(),abilities:new Map(),pokemon:new Map()};
let snapshots=0,pokemon=0,blocks=0;
for(const snapshot of manifest.snapshots.filter(row=>row.directory.includes('/archive/'))) {
  const path='.'+snapshot.directory;
  const index=JSON.parse(await readFile(path+'/index.json','utf8'));
  if(index.localizationVersion!==4||index.source!==snapshot.source)throw Error(`快照版本不一致：${path}`);
  const ids=new Set(index.pokemon.map(row=>row.id));
  const found=new Set();
  for(const row of index.pokemon) {
    if(!Number.isFinite(row.usage)||row.usage<0||row.usage>1)throw Error(`使用率无效：${path}/${row.id}`);
    if(!row.zh)coverage.pokemon.set(row.id,row.en);
  }
  for(let bucket=0;bucket<8;bucket++) {
    const details=JSON.parse(gunzipSync(await readFile(`${path}/details-${bucket}.json.gz`)));
    blocks++;
    for(const [id,detail] of Object.entries(details)) {
      if(!ids.has(id)||detailBucket(id)!==bucket||found.has(id))throw Error(`详情分块不一致：${path}/${id}`);
      found.add(id);
      for(const key of ['moves','items','abilities','spreads','teraTypes','teammates'])for(const row of detail[key]) {
        if(!Number.isFinite(row.share)||row.share<0)throw Error(`配置比例无效：${path}/${id}/${key}`);
        if(coverage[key]&&!row.zh)coverage[key].set(row.name,Math.max(coverage[key].get(row.name)||0,row.share));
      }
      for(const row of detail.counters)if(![row.encounters,row.probability,row.deviation].every(Number.isFinite))throw Error(`克制值无效：${path}/${id}`);
    }
  }
  if(found.size!==ids.size)throw Error(`缺少详情：${path}`);
  snapshots++;pokemon+=ids.size;
  if(snapshots%200===0)console.log(`Verified ${snapshots}/${plan.snapshots.length}`);
}
const report={verifiedAt:new Date().toISOString(),months:plan.months,snapshots,formats:new Set(plan.snapshots.map(row=>row.format)).size,pokemonRecords:pokemon,blocks,missingTranslations:Object.fromEntries(Object.entries(coverage).map(([kind,rows])=>[kind,[...rows].sort((a,b)=>typeof a[1]==='number'?b[1]-a[1]:a[0].localeCompare(b[0]))]))};
await writeFile('public/data/verification-report.json',JSON.stringify(report,null,2)+'\n','utf8');
console.log(JSON.stringify({snapshots,pokemonRecords:pokemon,blocks,missing:Object.fromEntries(Object.entries(coverage).map(([key,rows])=>[key,rows.size]))}));
