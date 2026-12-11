import { readFile, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export async function localManifest(root) {
  const manifest=JSON.parse(await readFile(resolve(root,'public/data/manifest.json'),'utf8'));
  const present=await Promise.all(manifest.snapshots.map(async row=>{
    const path=resolve(root,'.'+row.directory);
    if(!path.startsWith(root+sep)) return false;
    try {
      const index=JSON.parse(await readFile(path+'/index.json','utf8'));
      if(index.detailLayout==='buckets-v1') await Promise.all(Array.from({length:8},(_,i)=>access(`${path}/details-${i}.json.gz`)));
      return true;
    } catch {return false;}
  }));
  return {...manifest,snapshots:manifest.snapshots.filter((_,i)=>present[i])};
}
