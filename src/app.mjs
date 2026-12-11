import { renderGlossary } from './glossary.mjs';
import { renderRows, renderCounters, configureNames } from './render.mjs';
import { search } from './search.mjs';
import { availableFormats, availableRatings, availableSeries, availableMonths, formatLabel, detailBucket } from './snapshots.mjs';
const $ = id => document.getElementById(id);
let manifest, catalog, effects = {}, entries = [], currentIndex, revision = 0, detailRevision = 0, selectedPokemon = null, retryAfterUpdate = false, lastRecoveryAttempt = null;
const chunks = new Map();
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const percent = value => `${(value * 100).toFixed(2)}%`;
async function json(path) { const response = await fetch(path); if (!response.ok) { const body=await response.json().catch(()=>({})); throw Error(body.error || '数据暂不可用，请稍后重试。'); } return response.json(); }
function options(id, values) { $(id).replaceChildren(...values.map(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; return option; })); }
function renderList() {
  const kind = $('search-kind').value;
  const query=$('search').value;
  const stats=new Map(entries.map(entry=>[entry.id,entry]));
  const source=kind==='pokemon' ? (query.trim() ? (catalog?.pokemon||[]).map(entry=>({...entry,...stats.get(entry.id)})) : entries) : catalog?.[kind]||[];
  const filtered = search(source, query);
  $('count').textContent = `${filtered.length} ${kind==='pokemon'?'只':'项'}`;
  $('list-title').textContent = kind === 'pokemon' ? (query.trim()?'宝可梦名称搜索':'环境使用率') : {move:'招式词典',item:'道具词典',ability:'特性词典'}[kind];
  $('list').innerHTML = filtered.length ? filtered.map(entry => `<button class="pokemon" data-id="${escape(entry.id)}" data-kind="${kind}" aria-pressed="${kind==='pokemon'&&entry.id===selectedPokemon}"><span class="rank">${entry.rank ? `#${entry.rank}` : ''}</span><span class="names"><strong>${escape(entry.zh || entry.en)}</strong><small>${escape(entry.en)}</small></span>${entry.usage === undefined ? (kind==='pokemon'?'<small>当前快照无数据</small>':'') : `<span class="usage">${percent(entry.usage)}</span>`}</button>`).join('') : '<p class="empty">没有匹配结果，试试中文、英文或拼音。</p>';
}
async function fetchDetail(id, index) {
  if (index.detailLayout !== 'buckets-v1') return json(`${index.directory}/${id}.json`);
  const path = `${index.directory}/details-${detailBucket(id)}.json`;
  if (!chunks.has(path)) {
    if (chunks.size >= 8) chunks.delete(chunks.keys().next().value);
    chunks.set(path, json(path).catch(error => { chunks.delete(path); throw error; }));
  }
  const detail = (await chunks.get(path))[id];
  if (!detail) throw Error('此快照未提供该宝可梦详情。');
  return detail;
}
function updateFilters() {
  const format = $('format').value || 'gen9ou', rating = Number($('rating').value || 1695);
  options('format', availableFormats(manifest.snapshots, $('month').value, $('series').value).map(value => [value, formatLabel(value, manifest.formats[value] || value)]));
  if ([...$('format').options].some(option => option.value === format)) $('format').value = format;
  const ratings = availableRatings(manifest.snapshots, $('month').value, $('format').value);
  options('rating', ratings.map(value => [value, value === 0 ? '全部分段' : `${value}+`]));
  $('rating').value = ratings.includes(rating) ? rating : ratings.includes(1630) ? 1630 : ratings.at(-1);
}
async function selectPokemon(id) {
  selectedPokemon=id;
  const version = ++detailRevision;
  document.querySelectorAll('.pokemon').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === id)));
  const stats=entries.find(entry=>entry.id===id);
  const name=stats||catalog.pokemon.find(entry=>entry.id===id);
  if(!stats||!currentIndex) {
    $('detail').innerHTML=`<article class="detail-card"><h2>${escape(name?.zh||name?.en||id)}</h2><p>${escape(name?.en||id)}</p><p class="detail-note">当前月份、分级与分段未提供该宝可梦的统计。请选择其他分级查看；无统计不代表被禁止使用。</p></article>`;
    return;
  }
  $('detail').innerHTML = '<p class="empty">正在加载详情…</p>';
  try {
    const detail = await fetchDetail(id, currentIndex);
    if (version !== detailRevision) return;
    const entry = entries.find(entry => entry.id === id);
    const groups = [['moves','常见招式'],['items','常见道具'],['abilities','常见特性'],['spreads',/^gen[12]/.test(currentIndex.format)?'努力值（Showdown 表示）':'性格与 EV'],['teraTypes','太晶属性'],['teammates','常见队友（配队参考）']];
    $('detail').innerHTML = `<article class="detail-card"><h2>${escape(entry.zh || entry.en)}</h2><div class="detail-sub">${escape(entry.en)} · ${escape(currentIndex.month)} · ${escape(formatLabel(currentIndex.format, manifest.formats[currentIndex.format]))} · ${currentIndex.rating}+</div><div class="metrics"><div><strong>${percent(entry.usage)}</strong><span>加权使用率</span></div><div><strong>#${entry.rank}</strong><span>环境排名</span></div></div>${groups.map(([key,title]) => `<section class="stat-group"><h3>${title}</h3>${detail[key]?.length ? renderRows(detail[key], {legacySpreads:key==='spreads'&&/^gen[12]/.test(currentIndex.format),kind:{moves:'move',items:'item',abilities:'ability',teraTypes:'type',teammates:'pokemon'}[key]}) : '<p class="detail-note">此快照未提供该项统计。</p>'}</section>`).join('')}<section class="stat-group"><h3>Checks & Counters</h3>${detail.counters?.length ? renderCounters(detail.counters) : '<p class="detail-note">此快照未提供该项统计。</p>'}<p class="detail-note">克制统计来自历史遭遇，不等同于单挑胜率；chaos 未提供 KO 与换出比例的拆分。EV 顺序：HP / Atk / Def / SpA / SpD / Spe。</p></section><p class="detail-note">${currentIndex.demo ? '演示快照 · 非真实环境数据' : `来源：Smogon · 导入时间 ${escape(currentIndex.generatedAt)}`}</p></article>`;
  } catch (error) { if (version === detailRevision) $('detail').textContent = error.message; }
}
async function load() {
  const previousEntries=entries,previousIndex=currentIndex;
  const version = ++revision; ++detailRevision; $('status').textContent = '正在加载环境数据…';
  const snapshot = manifest.snapshots.find(item => item.month === $('month').value && item.format === $('format').value && String(item.rating) === $('rating').value);
  if (!snapshot) { $('status').textContent = '该组合暂无数据，请选择其他月份、规则或分段。'; return; }
  try {
    if(snapshot.remote) $('status').textContent='正在从 Smogon 请求历史数据…';
    const index = await json(`${snapshot.directory}/index.json`);
    if (version !== revision) return;
    retryAfterUpdate=false;currentIndex = { ...snapshot, ...index }; entries = index.pokemon; document.querySelector('.notice').textContent = index.demo ? '当前为演示数据，数值不代表真实天梯环境。' : `Smogon 官方月度统计 · ${snapshot.month} · ${formatLabel(snapshot.format, manifest.formats[snapshot.format])} · ${snapshot.rating}+。数据按月发布；中文来自 PokéAPI，未收录的内容保留英文。`;
    renderList(); $('status').textContent = `${index.demo ? '演示快照' : 'Smogon 月度快照'} · ${snapshot.month} · ${entries.length} 只宝可梦`;
    if ($('search-kind').value === 'pokemon' && (selectedPokemon||entries.length)) selectPokemon(selectedPokemon||entries[0].id);
  } catch (error) { if (version === revision) { retryAfterUpdate=true;entries=previousEntries;currentIndex=previousIndex;renderList();$('status').textContent = error.message; } }
}
$('detail').addEventListener('click',event=>{
  const term=event.target.closest('button[data-term-id]');
  if(term) {
    const entry=catalog[term.dataset.termKind]?.find(row=>row.id===term.dataset.termId);
    if(!entry) return;
    ++detailRevision;
    $('detail').innerHTML='<button class="term-link" data-return-pokemon>← 返回宝可梦统计</button>'+renderGlossary(entry,effects[entry.kind]?.[entry.id]);
  } else if(event.target.closest('[data-return-pokemon]')&&selectedPokemon) selectPokemon(selectedPokemon);
});
$('search').addEventListener('input', renderList);
$('search-kind').addEventListener('change', () => { ++detailRevision; $('detail').replaceChildren(); renderList(); if ($('search-kind').value === 'pokemon' && (selectedPokemon||entries.length)) selectPokemon(selectedPokemon||entries[0].id); });
$('list').addEventListener('click', event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  if (button.dataset.kind === 'pokemon') selectPokemon(button.dataset.id);
  else {
    ++detailRevision;
    const entry = catalog[button.dataset.kind].find(entry => entry.id === button.dataset.id);
    $('detail').innerHTML = renderGlossary(entry, effects[button.dataset.kind]?.[entry.id]);
  }
});
void showUpdateStatus();
setInterval(showUpdateStatus,15000);
try {
  [manifest,catalog,effects] = await Promise.all([json('/api/manifest'),json('/public/data/catalog.json'),json('/public/data/effects.json').catch(()=>({}))]);
  configureNames(catalog);
  const available=await json('/public/data/available-snapshots.json');
  const localKeys=new Set(manifest.snapshots.map(row=>`${row.month}/${row.format}/${row.rating}`));
  for(const row of available.snapshots) if(!localKeys.has(`${row.month}/${row.format}/${row.rating}`)) {
    manifest.snapshots.push({...row,remote:true,directory:`/api/stats/${row.month}/${row.format}-${row.rating}`});
    manifest.formats[row.format]=row.label;
  }
  options('series', availableSeries(manifest.snapshots).map(value => [value,value==='champions'?'Champions':value==='other'?'其他规则':`第 ${value.slice(3)} 世代`]));
  function updateMonths() {
    const previous=$('month').value;
    const months=availableMonths(manifest.snapshots,$('series').value);
    options('month',months.map(value=>[value,value+(manifest.snapshots.some(row=>row.month===value&& !row.remote&&availableSeries([row]).includes($('series').value))?' · 本地':' · 按需获取')]));
    if(months.includes(previous)) $('month').value=previous;
  }
  updateMonths();
  $('series').addEventListener('change',()=>{updateMonths();updateFilters();load();});
  updateFilters();
  ['month','format'].forEach(id => $(id).addEventListener('change', () => { updateFilters(); load(); }));
  $('rating').addEventListener('change', load);
  await load();
} catch (error) { $('status').textContent = error.message; }

async function showUpdateStatus() {
  try {
    const state=await json('/api/update-status');
    const date=value=>new Date(value).toLocaleString('zh-CN');
    $('update-status').textContent=state.running?'正在后台检查并同步新记录，现有数据可继续浏览。':state.error?`上次自动更新失败：${state.error}。现有数据保留，将在下次检查重试。`:state.lastSuccessAt?`最近自动更新完成：${date(state.lastSuccessAt)}。刷新页面可加载最新目录。`:'启动时自动检查新记录；持续运行时每 24 小时再检查一次。';
    if(retryAfterUpdate&&!state.running&&state.lastFinishedAt&&lastRecoveryAttempt!==state.lastFinishedAt) {lastRecoveryAttempt=state.lastFinishedAt;retryAfterUpdate=false;await load();}
    if(state.nextCheckAt) $('update-status').textContent+=` 下次检查：${date(state.nextCheckAt)}。`;
  } catch { $('update-status').textContent='自动更新状态暂不可用，请确认已启动最新版本的本地服务。'; }
}
