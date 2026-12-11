import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, writeFile, readFile, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { localManifest } from '../scripts/local-manifest.mjs';

test('fresh checkout started from another cwd imports missing archives and reports real local data', {timeout:30000}, async()=>{
  const base=resolve('data/raw');await mkdir(base,{recursive:true});
  const temp=await mkdtemp(resolve(base,'cold-start-'));
  assert.ok(temp.startsWith(base+sep));
  let child,logs='';
  try {
    await Promise.all(['scripts','src'].map(name=>cp(name,resolve(temp,name),{recursive:true})));
    await cp('index.html',resolve(temp,'index.html'));
    await mkdir(resolve(temp,'public/data'),{recursive:true});
    const snapshot={month:'2026-12',format:'gen9championsou',rating:1630,directory:'/public/stats/archive/2026-12/gen9championsou-1630',source:'https://www.smogon.com/stats/2026-12/chaos/gen9championsou-1630.json',label:'[Gen 9 Champions] OU'};
    const catalog={pokemon:[{id:'gholdengo',en:'Gholdengo',zh:'赛富豪',kind:'pokemon'}],move:[],item:[],ability:[]};
    await writeFile(resolve(temp,'public/data/catalog.json'),JSON.stringify(catalog),'utf8');
    await writeFile(resolve(temp,'public/data/manifest.json'),JSON.stringify({snapshots:[snapshot],formats:{gen9championsou:snapshot.label}}),'utf8');
    await writeFile(resolve(temp,'public/data/available-snapshots.json'),JSON.stringify({snapshots:[snapshot]}),'utf8');
    assert.equal((await localManifest(temp)).snapshots.length,0,'tracked manifest must not imply missing archives are local');
    child=spawn(process.execPath,[resolve(temp,'scripts/serve.mjs')],{cwd:base,env:{...process.env,HOST:'127.0.0.1',PORT:'0',NODE_OPTIONS:`--import=${pathToFileURL(resolve('tests/fixtures/upstream.fixture.mjs')).href}`},stdio:['ignore','pipe','pipe'],windowsHide:true});
    child.stdout.on('data',data=>{logs+=data;});child.stderr.on('data',data=>{logs+=data;});
    for(let i=0;i<100&&!logs.includes('Open http');i++)await new Promise(r=>setTimeout(r,50));
    const origin=logs.match(/Open (http:\/\/127\.0\.0\.1:\d+)/)?.[1];assert.ok(origin,logs);
    assert.equal((await fetch(origin+'/')).status,200,'must serve assets from script location');
    let state;
    for(let i=0;i<150;i++) {
      state=await fetch(origin+'/api/update-status').then(r=>r.json());
      if(state.lastFinishedAt)break;
      await new Promise(r=>setTimeout(r,50));
    }
    assert.equal(state.error,null,logs);assert.ok(state.lastSuccessAt,logs);
    const manifest=await fetch(origin+'/api/manifest').then(r=>r.json());
    assert.equal(manifest.snapshots.length,5,'Champions four months plus other one month');
    const index=await fetch(origin+snapshot.directory+'/index.json').then(r=>r.json());
    assert.equal(index.pokemon[0].zh,'赛富豪');
    assert.ok(JSON.parse(await readFile(resolve(temp,'public/data/update-status.json'),'utf8')).lastSuccessAt);
  } finally {
    if(child) {child.kill();await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});}
    // temp was resolved and verified inside the dedicated workspace test directory.
    await rm(temp,{recursive:true,force:true});
  }
});
