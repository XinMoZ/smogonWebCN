import { readFile } from 'node:fs/promises';
import { convert } from './import-stats.mjs';
import { detailBucket } from '../src/snapshots.mjs';
import { gunzipSync } from 'node:zlib';

const cache=new Map(),pending=new Map();
export async function historyData(month,format,rating,bucket) {
  const available=JSON.parse(await readFile('public/data/available-snapshots.json','utf8'));
  const snapshot=available.snapshots.find(row=>row.month===month&&row.format===format&&String(row.rating)===rating);
  if(!snapshot || (bucket!==null&&!/^[0-7]$/.test(bucket))) throw Error('无效或未收录的快照。');
  // A cold page may still hold an API URL after the background importer finishes.
  try {
    const path='.'+snapshot.directory;
    if(bucket===null) return JSON.parse(await readFile(path+'/index.json','utf8'));
    return JSON.parse(gunzipSync(await readFile(`${path}/details-${bucket}.json.gz`)));
  } catch {}
  const key=`${month}/${format}/${rating}`;
  if(!cache.has(key)) {
    if(!pending.has(key)) pending.set(key,(async()=>{
      // History is kept only in bounded process memory, never added to local archives.
      const response=await fetch(snapshot.source,{redirect:'error',signal:AbortSignal.timeout(90000)});
      if(!response.ok) throw Error(`上游返回 HTTP ${response.status}`);
      const raw=await response.json();
      if(raw.info?.metagame!==format||raw.info?.cutoff!==Number(rating)) throw Error('上游快照不匹配。');
      const catalog=JSON.parse(await readFile('public/data/catalog.json','utf8'));
      const converted=convert(raw,Object.values(catalog).flat());
      if(cache.size>=3) cache.delete(cache.keys().next().value);
      cache.set(key,{...converted,generatedAt:new Date().toISOString(),battles:raw.info['number of battles']});
    })().finally(()=>pending.delete(key)));
    await pending.get(key);
  }
  const value=cache.get(key);
  if(bucket!==null) return Object.fromEntries(Object.entries(value.details).filter(([id])=>detailBucket(id)===Number(bucket)));
  return {demo:false,detailLayout:'buckets-v1',source:snapshot.source,generatedAt:value.generatedAt,battles:value.battles,pokemon:value.pokemon};
}
