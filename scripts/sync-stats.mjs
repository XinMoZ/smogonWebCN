import { isMain } from './cli.mjs';
import { mkdir, readFile, writeFile, rename, readdir, rm, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { fetchJSON, cachedFetch } from './network.mjs';
import { parseFormats, isSixSingles } from './format-catalog.mjs';
import { convert } from './import-stats.mjs';
import { detailBucket, retainSnapshots } from '../src/snapshots.mjs';

const save = async (path, value) => { await writeFile(path+'.tmp',JSON.stringify(value)+'\n','utf8'); await rename(path+'.tmp',path); };
const compress=promisify(gzip);
export async function discover() {
  const root = await cachedFetch('https://www.smogon.com/stats/', {refresh:true});
  const months = [...new Set([...root.matchAll(/href="(\d{4}-\d{2})\/"/g)].map(match=>match[1]))].sort().reverse().slice(0,12);
  if (months.length !== 12) throw Error('未能发现完整的 12 个已发布月份。');
  const definitions = parseFormats(await cachedFetch('https://raw.githubusercontent.com/smogon/pokemon-showdown/master/config/formats.ts',{refresh:true}));
  const snapshots = [], excluded = [];
  for (const month of months) {
    const listing = await cachedFetch(`https://www.smogon.com/stats/${month}/chaos/`,{refresh:months.indexOf(month)<2});
    for (const match of listing.matchAll(/href="([a-z0-9]+)-(\d+)\.json"/g)) {
      const [_,format,rating] = match;
      if (!isSixSingles(format,definitions)) { excluded.push({month,format,rating:Number(rating)}); continue; }
      snapshots.push({month,format,rating:Number(rating),directory:`/public/stats/archive/${month}/${format}-${rating}`,source:`https://www.smogon.com/stats/${month}/chaos/${format}-${rating}.json`,label:definitions[format]?.name || format});
    }
  }
  return {months,retention:{championsMonths:4,otherMonths:1},availableSnapshots:snapshots,snapshots:retainSnapshots(snapshots,months),excluded};
}
async function sync() {
  const catalog = JSON.parse(await readFile('public/data/catalog.json','utf8'));
  const names = Object.values(catalog).flat();
  const found = await discover();
  await save('public/data/sync-plan.json',found);
  await save('public/data/available-snapshots.json',{months:found.months,snapshots:found.availableSnapshots});
  if (process.argv.includes('--discover-only')) { console.log(`${found.months.join(', ')}; ${found.snapshots.length} snapshots`); return; }
  const report={startedAt:new Date().toISOString(),months:found.months,requested:found.snapshots.length,completed:0,failures:[],skippedEntries:0};
  let manifest=JSON.parse(await readFile('public/data/manifest.json','utf8'));
  manifest.schemaVersion=2;
  manifest.retention=found.retention;
  const allowed=new Set(found.snapshots.map(row=>`${row.month}/${row.format}/${row.rating}`));
  // Preserve the previous usable catalog if any downloads fail.
  manifest.formats={...manifest.formats,...Object.fromEntries(found.snapshots.map(row=>[row.format,row.label]))};
  let cursor=0;
  // Prefer current OU, then current other formats, then history.
  const jobs=found.snapshots.sort((a,b)=>b.month.localeCompare(a.month) || (a.format==='gen9ou'?-1:b.format==='gen9ou'?1:a.format.localeCompare(b.format)) || a.rating-b.rating);
  async function worker() {
    while(cursor<jobs.length) {
      const snapshot=jobs[cursor++];
      try {
        const path='.'+snapshot.directory;
        let existing;
        try {existing=JSON.parse(await readFile(path+'/index.json','utf8'));await Promise.all(Array.from({length:8},(_,i)=>access(`${path}/details-${i}.json.gz`)));} catch {existing=null;}
        if (!existing || existing.localizationVersion!==4) {
          const raw=await fetchJSON(snapshot.source);
          if(raw.info.metagame!==snapshot.format || raw.info.cutoff!==snapshot.rating) throw Error('源文件与目录不匹配');
          const result=convert(raw,names);
          report.skippedEntries+=result.skipped?.length||0;
          await mkdir(path,{recursive:true});
          const buckets=Array.from({length:8},()=>({}));
          for(const [id,detail] of Object.entries(result.details)) buckets[detailBucket(id)][id]=detail;
          await Promise.all(buckets.map(async (bucket,i)=>writeFile(`${path}/details-${i}.json.gz`,await compress(JSON.stringify(bucket)))));
          await save(path+'/index.json',{demo:false,localizationVersion:4,detailLayout:'buckets-v1',generatedAt:new Date().toISOString(),source:snapshot.source,battles:raw.info['number of battles'],skipped:result.skipped,pokemon:result.pokemon});
        }
        // No await between reading and replacing shared manifest state.
        manifest.snapshots=manifest.snapshots.filter(item=>!(item.month===snapshot.month&&item.format===snapshot.format&&item.rating===snapshot.rating));
        manifest.snapshots.push(snapshot); manifest.formats[snapshot.format]=snapshot.label;
        report.completed++;
      } catch(error) {report.failures.push({...snapshot,error:error.message});console.error('FAILED',snapshot.source,error.message);}
      if(report.completed%20===0) console.log(`Progress ${report.completed}/${jobs.length}; failed ${report.failures.length}`);
    }
  }
  await Promise.all(Array.from({length:4},worker));
  if(!report.failures.length) manifest.snapshots=manifest.snapshots.filter(row=>row.month==='demo'||allowed.has(`${row.month}/${row.format}/${row.rating}`));
  manifest.snapshots.sort((a,b)=>b.month.localeCompare(a.month)||a.format.localeCompare(b.format)||a.rating-b.rating);
  await save('public/data/manifest.json',manifest);
  if(!report.failures.length) {
    const archiveRoot=resolve('public/stats/archive');
    const retained=new Set(manifest.snapshots.map(row=>resolve('.'+row.directory)));
    for(const month of await readdir(archiveRoot)) {
      if(!/^\d{4}-\d{2}$/.test(month)) continue;
      for(const folder of await readdir(resolve(archiveRoot,month))) {
        if(!/^[a-z0-9]+-\d+$/.test(folder)) continue;
        const target=resolve(archiveRoot,month,folder);
        if(!target.startsWith(archiveRoot+sep)||retained.has(target)) continue;
        await rm(target,{recursive:true});
        const source=`https://www.smogon.com/stats/${month}/chaos/${folder}.json`;
        await rm(`data/raw/cache/${createHash('sha256').update(source).digest('hex')}.txt`,{force:true});
      }
    }
  }
  report.finishedAt=new Date().toISOString();
  await save('public/data/sync-report.json',report);
  console.log(JSON.stringify({requested:report.requested,completed:report.completed,failures:report.failures.length,skippedEntries:report.skippedEntries}));
  if(report.failures.length) process.exitCode=1;
}
if(isMain(import.meta.url)) await sync();
