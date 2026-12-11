import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdater, DAY } from '../scripts/auto-update.mjs';

test('checks at startup and every 24 hours without overlapping imports',async()=>{
  let callback,delay,finish,calls=0,saves=0;
  const updater=createUpdater({
    run:()=>{calls++;return new Promise(resolve=>{finish=resolve;});},
    every:(fn,ms)=>{callback=fn;delay=ms;return {unref(){}};},cancel:()=>{},
    now:()=>new Date('2026-12-11T00:00:00Z'),persist:async()=>{saves++;}
  });
  updater.start();
  assert.equal(calls,1);assert.equal(delay,DAY);assert.equal(updater.status.running,true);
  callback();assert.equal(calls,1);
  finish();await updater.check();
  assert.equal(updater.status.running,false);assert.equal(saves,1);
  assert.equal(updater.status.lastSuccessAt,'2026-12-11T00:00:00.000Z');
  callback();assert.equal(calls,2);finish();await updater.check();updater.stop();
});
test('a failed check keeps last success and can recover next day',async()=>{
  let fail=true;
  const updater=createUpdater({run:async()=>{if(fail)throw Error('offline');}});
  updater.status.lastSuccessAt='previous';
  await updater.check();assert.equal(updater.status.error,'offline');assert.equal(updater.status.lastSuccessAt,'previous');
  fail=false;await updater.check();assert.equal(updater.status.error,null);assert.notEqual(updater.status.lastSuccessAt,'previous');
});
