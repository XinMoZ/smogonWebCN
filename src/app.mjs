import { search } from './search.mjs';
const $ = id => document.getElementById(id);
let manifest, entries = [], currentIndex, revision = 0, detailRevision = 0;
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const percent = value => `${(value * 100).toFixed(2)}%`;
async function json(path) { const response = await fetch(path); if (!response.ok) throw Error('数据暂不可用，请稍后重试。'); return response.json(); }
function options(id, values) { $(id).replaceChildren(...values.map(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; return option; })); }
function renderList() {
  const filtered = search(entries, $('search').value);
  $('count').textContent = `${filtered.length} 只`;
  $('list').innerHTML = filtered.length ? filtered.map(entry => `<button class="pokemon" data-id="${escape(entry.id)}" aria-pressed="false"><span class="rank">#${entry.rank}</span><span class="names"><strong>${escape(entry.zh || entry.en)}</strong><small>${escape(entry.en)}</small></span><span class="usage">${percent(entry.usage)}</span></button>`).join('') : '<p class="empty">没有匹配结果，试试中文、英文或拼音。</p>';
}
async function selectPokemon(id) {
  const version = ++detailRevision;
  document.querySelectorAll('.pokemon').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === id)));
  $('detail').innerHTML = '<p class="empty">正在加载详情…</p>';
  try {
    const detail = await json(`${currentIndex.directory}/${id}.json`);
    if (version !== detailRevision) return;
    const entry = entries.find(entry => entry.id === id);
    const groups = [['moves','常见招式'],['items','常见道具'],['abilities','常见特性'],['spreads','性格与 EV'],['teraTypes','太晶属性'],['teammates','常见队友']];
    $('detail').innerHTML = `<article class="detail-card"><h2>${escape(entry.zh || entry.en)}</h2><div class="detail-sub">${escape(entry.en)} · ${escape(currentIndex.month)} · ${escape(currentIndex.format)} · ${currentIndex.rating}+</div><div class="metrics"><div><strong>${percent(entry.usage)}</strong><span>加权使用率</span></div><div><strong>#${entry.rank}</strong><span>环境排名</span></div></div>${groups.map(([key,title]) => `<section class="stat-group"><h3>${title}</h3>${detail[key]?.length ? detail[key].map(row => `<div class="stat-row"><span>${escape(row.zh || row.name)}${row.zh ? ` <small>${escape(row.name)}</small>` : ''}</span><strong>${percent(row.share)}</strong><span class="bar" style="width:${Math.max(0,Math.min(100,row.share*100))}%"></span></div>`).join('') : '<p class="detail-note">此快照未提供该项统计。</p>'}</section>`).join('')}<section class="stat-group"><h3>Checks & Counters</h3>${detail.counters?.length ? detail.counters.map(row => `<p class="detail-note">${escape(row.name)} · 遭遇结果比例 ${row.probability === undefined ? "—" : percent(row.probability)} · 偏差 ${percent(row.deviation)} · 加权遭遇 ${row.encounters.toFixed(1)}</p>`).join('') : '<p class="detail-note">此快照未提供该项统计。</p>'}<p class="detail-note">克制统计来自历史遭遇，不等同于单挑胜率；chaos 未提供 KO 与换出比例的拆分。EV 顺序：HP / Atk / Def / SpA / SpD / Spe。</p></section><p class="detail-note">${currentIndex.demo ? '演示快照 · 非真实环境数据' : `来源：Smogon · 导入时间 ${escape(currentIndex.generatedAt)}`}</p></article>`;
  } catch (error) { if (version === detailRevision) $('detail').textContent = error.message; }
}
async function load() {
  const version = ++revision; ++detailRevision; entries = []; renderList(); $('detail').replaceChildren(); $('status').textContent = '正在加载环境数据…';
  const snapshot = manifest.snapshots.find(item => item.month === $('month').value && item.format === $('format').value && String(item.rating) === $('rating').value);
  if (!snapshot) { $('status').textContent = '该组合暂无数据，请选择其他月份、规则或分段。'; return; }
  try {
    const index = await json(`${snapshot.directory}/index.json`);
    if (version !== revision) return;
    currentIndex = { ...snapshot, ...index }; entries = index.pokemon; document.querySelector('.notice').textContent = index.demo ? '当前为演示数据，数值不代表真实天梯环境。' : `Smogon 官方月度统计 · ${snapshot.month} · ${snapshot.format} · ${snapshot.rating}+。数据不是实时统计；尚未翻译的名称保留上游名称。`;
    renderList(); $('status').textContent = `${index.demo ? '演示快照' : 'Smogon 月度快照'} · ${snapshot.month} · ${entries.length} 只宝可梦`;
    if (entries.length) selectPokemon(entries[0].id);
  } catch (error) { if (version === revision) $('status').textContent = error.message; }
}
$('search').addEventListener('input', renderList);
$('list').addEventListener('click', event => { const button = event.target.closest('button[data-id]'); if (button) selectPokemon(button.dataset.id); });
try {
  manifest = await json('/public/data/manifest.json');
  options('month', [...new Set(manifest.snapshots.map(item => item.month))].sort().reverse().map(value => [value,value]));
  options('format', [...new Set(manifest.snapshots.map(item => item.format))].map(value => [value,manifest.formats[value] || value]));
  options('rating', [...new Set(manifest.snapshots.map(item => item.rating))].sort((a,b) => a-b).map(value => [value,`${value}+`]));
  ['month','format','rating'].forEach(id => $(id).addEventListener('change', load));
  await load();
} catch (error) { $('status').textContent = error.message; }
