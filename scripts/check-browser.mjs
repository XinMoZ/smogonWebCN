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
  assert.equal(await page.locator('.intro').count(),0);
  async function checkListScroll() {
    assert.ok(await page.locator('#list').evaluate(list=>{
      const pageTop=window.scrollY;
      list.scrollTop=0;list.scrollTop=100;
      return list.scrollHeight>list.clientHeight && list.scrollTop>0 && window.scrollY===pageTop;
    }),'Results must scroll independently of the page');
  }
  for(const kind of ['move','item','ability','pokemon']) {
    await page.locator('#search-kind').selectOption(kind);
    await checkListScroll();
  }
  assert.equal(await page.locator('#series').inputValue(),'champions');
  assert.equal(await page.locator('#format').inputValue(),'gen9championsou');
  const latest=await page.locator('#month').inputValue();
  const expectedMonths=await page.evaluate(async()=>{
    const data=await fetch('/public/data/available-snapshots.json').then(r=>r.json());
    return [...new Set(data.snapshots.filter(row=>/champions|champoins/.test(row.format)).map(row=>row.month))].sort().reverse();
  });
  assert.deepEqual(await page.locator('#month option').evaluateAll(rows=>rows.map(row=>row.value)),expectedMonths);
  assert.ok(await page.locator('#month option').evaluateAll(options=>options.every(option=>option.textContent===option.value)));
  assert.ok(!(await page.locator('#series').innerText()).includes('9350'));
  assert.equal(await page.locator('main > details').count(),0);
  await page.locator('#update-status').filter({hasText:/后台|自动更新/}).waitFor();
  await page.locator('#detail h2').waitFor();
  await page.locator('#format').selectOption('gen9championsuu');
  await page.locator('#detail h2').waitFor();
  const independent=await page.evaluate(async(latest)=>{
    const [catalog,manifest]=await Promise.all(['/public/data/catalog.json','/public/data/manifest.json'].map(url=>fetch(url).then(r=>r.json())));
    const current=manifest.snapshots.find(row=>row.month===latest&&row.format==='gen9championsuu'&&row.rating===1630);
    const other=manifest.snapshots.find(row=>row.month===latest&&row.format==='gen9ou'&&row.rating===1825);
    const [a,b]=await Promise.all([current,other].map(row=>fetch(row.directory+'/index.json').then(r=>r.json())));
    const ids=new Set(a.pokemon.map(row=>row.id));
    return b.pokemon.find(row=>!ids.has(row.id)&&catalog.pokemon.some(name=>name.id===row.id));
  },latest);
  assert.ok(independent,'Fixture needs a Pokemon absent from Champions UU');
  await page.locator('#search').fill(independent.en);
  await page.locator('#list [data-id="'+independent.id+'"]').click();
  await page.locator('#detail').filter({hasText:'未提供该宝可梦的统计'}).waitFor();
  await page.locator('#series').selectOption('gen9');
  await page.locator('#format').selectOption('gen9ou');
  await page.locator('#detail .metrics').waitFor();
  assert.equal(await page.locator('#search').inputValue(),independent.en);
  assert.ok((await page.locator('#detail').innerText()).includes(independent.en));
  await page.locator('#search').fill('');
  await page.locator('#format').selectOption('gen9ou');
  assert.equal(await page.locator('#month option').count(),12);
  for(const query of ['赛富豪','Gholdengo','saifuhao','sai fu hao','sfh']) {
    await page.locator('#search').fill(query);
    const target=page.locator('#list [data-id="gholdengo"]');
    await target.waitFor(); await target.click();
    await page.locator('#detail h2').filter({hasText:'赛富豪'}).waitFor();
  }
  assert.ok((await page.locator('#detail').innerText()).includes('讲究围巾'));
  assert.ok((await page.locator('#detail').innerText()).includes('胆小'));
  await page.locator('#search').fill('');
  await page.locator('#detail button[data-term-kind="move"]').first().click();
  await page.locator('#detail h3').filter({hasText:'效果说明'}).waitFor();
  assert.ok(!(await page.locator('#detail').innerText()).includes('拼音：'));
  assert.ok(!(await page.locator('#detail').innerText()).includes('首字母：'));
  await page.locator('#detail [data-return-pokemon]').click();
  await page.locator('#detail .metrics').waitFor();
  await page.locator('#format').selectOption('gen9uu');
  await page.locator('#status').filter({hasText:'只宝可梦'}).waitFor();
  const cutoff=await page.locator('#rating').inputValue();
  assert.ok(['0','1500','1630','1760'].includes(cutoff));
  await page.locator('#search-kind').selectOption('move');
  await page.locator('#search').fill('yinxingyan');
  await page.locator('#list [data-id="stealthrock"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('隐形岩'));
  assert.ok((await page.locator('#detail').innerText()).includes('效果说明'));
  assert.ok((await page.locator('#detail').innerText()).includes('属性：岩石'));
  assert.ok((await page.locator('#detail').innerText()).includes('Smogon 对战说明'));
  assert.ok((await page.locator('#detail').innerText()).includes('社区中文译文'));
  assert.ok(!(await page.locator('#detail').innerText()).includes('拼音：'));
  await page.locator('#search-kind').selectOption('item');
  await page.locator('#search').fill('hdx');
  await page.locator('#list [data-id="heavydutyboots"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('厚底靴'));
  assert.ok((await page.locator('#detail').innerText()).includes('陷阱'));
  assert.ok(!(await page.locator('#detail').innerText()).includes('首字母：'));
  await page.locator('#search-kind').selectOption('ability');
  await page.locator('#search').fill('zsl');
  await page.locator('#list [data-id="regenerator"]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('再生力'));
  assert.ok((await page.locator('#detail').innerText()).includes('回复'));
  await page.setViewportSize({width:390,height:844});
  await page.locator('#search').fill('');
  await checkListScroll();
  await page.locator('#search-kind').selectOption('pokemon');
  await page.locator('#search').fill('');
  await page.locator('#series').selectOption('gen3');
  await page.locator('#month').selectOption(latest);
  await page.locator('#format').selectOption('gen3ou');
  await page.locator('#search').fill('banjilasi');
  await page.locator('#list [data-id="tyranitar"]').click();
  await page.locator('#detail h2').filter({hasText:'班基拉斯'}).waitFor();
  assert.ok((await page.locator('#detail').innerText()).includes('扬沙'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.locator('#series').selectOption('gen2');
  await page.locator('#format').selectOption('gen2ou');
  await page.locator('#list [data-id="tyranitar"]').click();
  await page.locator('#detail h3').filter({hasText:'努力值（Showdown 表示）'}).waitFor();
  assert.ok(!(await page.locator('#detail').innerText()).includes('勤奋'));
  await page.locator('#search').fill('');
  await page.locator('#series').selectOption('gen1');
  await page.locator('#format').selectOption('gen1ou');
  await page.locator('#search').fill('tauros');
  await page.locator('#list [data-id="tauros"]').click();
  await page.locator('#detail h2').filter({hasText:'肯泰罗'}).waitFor();
  assert.ok((await page.locator('#detail').innerText()).includes('无特性'));
  await mkdir('data/raw',{recursive:true});
  await page.screenshot({path:'data/raw/mobile-preview.png',fullPage:true});
  const cold=await browser.newPage();
  await cold.route('**/api/manifest',async route=>{
    const response=await route.fetch();const body=await response.json();
    await route.fulfill({json:{...body,snapshots:[]}});
  });
  await cold.goto('http://127.0.0.1:5173/');
  await cold.locator('#list .pokemon').first().waitFor();
  assert.ok(await cold.locator('#month option').evaluateAll(options=>options.every(option=>option.textContent===option.value)));
  await cold.locator('#detail .metrics').waitFor();
  await cold.close();
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed: bilingual/pinyin search, gzip details, tier/cutoff, dictionaries, mobile width, no JS errors.');
} finally {await browser.close();}
