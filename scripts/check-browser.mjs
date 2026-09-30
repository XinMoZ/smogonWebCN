import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Use an installed Playwright runtime; this command never downloads a browser.
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/');
  await page.locator('#list .pokemon').first().waitFor();
  for(const query of ['赛富豪','Gholdengo','saifuhao','sai fu hao','sfh']) {
    await page.locator('#search').fill(query);
    const target=page.locator('#list [data-id="gholdengo"]');
    await target.waitFor(); await target.click();
    await page.locator('#detail h2').filter({hasText:'赛富豪'}).waitFor();
  }
  assert.ok((await page.locator('#detail').innerText()).includes('讲究围巾'));
  assert.ok((await page.locator('#detail').innerText()).includes('胆小'));
  await page.locator('#search').fill('');
  await page.locator('#format').selectOption('gen9uu');
  await page.locator('#status').filter({hasText:'只宝可梦'}).waitFor();
  const cutoff=await page.locator('#rating').inputValue();
  assert.ok(['0','1500','1630','1760'].includes(cutoff));
  await page.locator('#search-kind').selectOption('move');
  await page.locator('#search').fill('yinxingyan');
  await page.locator('#list [data-id="stealthrock"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('隐形岩'));
  await page.locator('#search-kind').selectOption('item');
  await page.locator('#search').fill('hdx');
  await page.locator('#list [data-id="heavydutyboots"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('厚底靴'));
  await page.locator('#search-kind').selectOption('ability');
  await page.locator('#search').fill('zsl');
  await page.locator('#list [data-id="regenerator"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('再生力'));
  await page.setViewportSize({width:390,height:844});
  await page.locator('#search-kind').selectOption('pokemon');
  await page.locator('#search').fill('');
  await page.locator('#month').selectOption('2025-09');
  await page.locator('#format').selectOption('gen3ou');
  await page.locator('#search').fill('banjilasi');
  await page.locator('#list [data-id="tyranitar"]').click();
  await page.locator('#detail h2').filter({hasText:'班基拉斯'}).waitFor();
  assert.ok((await page.locator('#detail').innerText()).includes('扬沙'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.locator('#format').selectOption('gen2ou');
  await page.locator('#list [data-id="tyranitar"]').click();
  await page.locator('#detail h3').filter({hasText:'努力值（Showdown 表示）'}).waitFor();
  assert.ok(!(await page.locator('#detail').innerText()).includes('勤奋'));
  await page.locator('#search').fill('');
  await page.locator('#format').selectOption('gen1ou');
  await page.locator('#search').fill('tauros');
  await page.locator('#list [data-id="tauros"]').click();
  await page.locator('#detail h2').filter({hasText:'肯泰罗'}).waitFor();
  assert.ok((await page.locator('#detail').innerText()).includes('无特性'));
  await mkdir('data/raw',{recursive:true});
  await page.screenshot({path:'data/raw/mobile-preview.png',fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed: bilingual/pinyin search, gzip details, tier/cutoff, dictionaries, mobile width, no JS errors.');
} finally {await browser.close();}
