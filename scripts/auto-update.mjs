import { spawn } from 'node:child_process';
import { readFile, writeFile, rename } from 'node:fs/promises';

export const DAY=24*60*60*1000;
export function runScript(script) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[script],{cwd:new URL('..',import.meta.url),stdio:'inherit',windowsHide:true});
    child.once('error',reject);
    child.once('exit',code=>code===0?resolve():reject(Error(`${script} exited ${code}`)));
  });
}
export function createUpdater({run=async()=>{await runScript('scripts/sync-stats.mjs');await runScript('scripts/sync-effects.mjs');},now=()=>new Date(),persist=async()=>{},every=setInterval,cancel=clearInterval}={}) {
  const status={running:false,lastStartedAt:null,lastFinishedAt:null,lastSuccessAt:null,error:null,nextCheckAt:null};
  let active,timer;
  async function check() {
    if(active) return active;
    status.running=true;status.lastStartedAt=now().toISOString();status.error=null;
    active=(async()=>{
      try {await run();status.lastSuccessAt=now().toISOString();}
      catch(error) {status.error=error.message;console.error('Automatic update failed:',error.message);}
      finally {
        status.running=false;status.lastFinishedAt=now().toISOString();
        try {await persist({...status});} catch(error) {console.error('Update status save failed:',error.message);}
      }
    })();
    try {await active;} finally {active=null;}
  }
  function start() {
    if(timer) return;
    status.nextCheckAt=new Date(now().getTime()+DAY).toISOString();
    timer=every(()=>{status.nextCheckAt=new Date(now().getTime()+DAY).toISOString();void check();},DAY);
    timer.unref?.();
    void check();
  }
  return {status,check,start,stop(){if(timer)cancel(timer);timer=null;}};
}
export async function startAutoUpdate() {
  const path='public/data/update-status.json';
  const updater=createUpdater({persist:async status=>{
    await writeFile(path+'.tmp',JSON.stringify(status)+'\n','utf8');await rename(path+'.tmp',path);
  }});
  try {const previous=JSON.parse(await readFile(path,'utf8'));updater.status.lastSuccessAt=previous.lastSuccessAt||null;} catch {}
  updater.start();
  return updater;
}
