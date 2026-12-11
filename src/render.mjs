import { toId } from './search.mjs';
import { renderAvatarHtml } from './avatar.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const percent = value => `${(value * 100).toFixed(2)}%`;

const STAT_LABELS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const TYPE_SLUGS = new Set([
  'normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison',
  'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark',
  'steel', 'fairy', 'stellar'
]);

const dictionaries = new Map();
const shared = new Map();

export function configureNames(catalog) {
  dictionaries.clear();
  shared.clear();
  for (const [kind, entries] of Object.entries(catalog)) {
    for (const entry of entries) {
      for (const id of [entry.id, toId(entry.en)]) {
        const key = `${kind}:${id}`;
        if (!dictionaries.has(key) || (!dictionaries.get(key).zh && entry.zh)) {
          dictionaries.set(key, entry);
        }
        if (['move', 'item', 'ability'].includes(kind) && (!shared.has(id) || (!shared.get(id).zh && entry.zh))) {
          shared.set(id, entry);
        }
      }
    }
  }
}

function expand(rows, render) {
  const head = rows.slice(0, 8).map(render).join('');
  if (rows.length <= 8) return head;
  return `${head}<details><summary>展开其他 ${rows.length - 8} 项</summary>${rows.slice(8).map(render).join('')}</details>`;
}

function renderEvPills(evString) {
  const parts = String(evString).split('/').map(Number);
  if (parts.length !== 6 || parts.some(Number.isNaN)) {
    return `<span class="ev-pill">${escape(evString)}</span>`;
  }
  const active = parts
    .map((val, idx) => (val > 0 ? `<span class="ev-pill">${val} ${STAT_LABELS[idx]}</span>` : ''))
    .filter(Boolean);
  return active.length ? active.join('') : '<span class="ev-pill">0 EV</span>';
}

function renderSpreadLabel(row, legacySpreads) {
  const raw = String(row.name ?? '');
  const colonIdx = raw.indexOf(':');
  const evPart = colonIdx >= 0 ? raw.slice(colonIdx + 1) : raw;
  if (legacySpreads) {
    return `<span class="spread-wrap"><span class="nature-tag">努力值</span>${renderEvPills(evPart)}<span class="spread-raw">${escape(evPart)}</span></span>`;
  }
  const natureEn = colonIdx >= 0 ? raw.slice(0, colonIdx) : '';
  const zhPrefix = row.zh ? String(row.zh).split(/[：:]/)[0] : '';
  const natureEntry = natureEn ? dictionaries.get(`nature:${toId(natureEn)}`) : undefined;
  const natureZh = zhPrefix || natureEntry?.zh;
  const natureText = natureZh
    ? `${escape(natureZh)}${natureEn ? ` <small>${escape(natureEn)}</small>` : ''}`
    : escape(natureEn || raw);
  return `<span class="spread-wrap"><span class="nature-tag">${natureText}</span>${renderEvPills(evPart)}<span class="spread-raw">${escape(evPart)}</span></span>`;
}

function renderTypeLabel(row, entry) {
  const rawId = toId(row.name);
  if (rawId === 'nothing' || rawId === 'none') {
    return `<span>无太晶 <small>${escape(row.name)}</small></span>`;
  }
  const slug = TYPE_SLUGS.has(rawId) ? rawId : 'unknown';
  const en = entry?.en || row.name;
  const zh = row.zh || entry?.zh || en;
  return `<span class="type-badge type-${slug}">${escape(zh)}</span>${zh !== en ? `<small>${escape(en)}</small>` : ''}`;
}

export const renderRows = (rows, { legacySpreads = false, kind } = {}) => expand(rows, row => {
  const shareWidth = Math.max(0, Math.min(100, (row.share || 0) * 100));

  if (legacySpreads || kind === 'spread') {
    return `<div class="stat-row"><span class="stat-label">${renderSpreadLabel(row, legacySpreads)}</span><strong class="stat-share">${percent(row.share)}</strong><div class="bar-track"><span class="bar" style="width:${shareWidth}%"></span></div></div>`;
  }

  const id = toId(row.name);
  const entry = dictionaries.get(`${kind}:${id}`) || (['move', 'item', 'ability'].includes(kind) ? shared.get(id) : undefined);

  if (kind === 'type') {
    return `<div class="stat-row"><span class="stat-label">${renderTypeLabel(row, entry)}</span><strong class="stat-share">${percent(row.share)}</strong><div class="bar-track"><span class="bar" style="width:${shareWidth}%"></span></div></div>`;
  }

  const name = entry?.en || row.name;
  const zh = row.zh || entry?.zh || (row.name === 'noability' ? '无特性' : undefined);
  const mismatch = !row.zh && entry && entry.kind !== kind;
  const category = { move: '招式', item: '道具', ability: '特性' }[entry?.kind];
  const label = `${escape(zh || name)}${zh ? ` <small>${escape(name)}</small>` : ''}`;

  let content = label;
  if (entry && ['move', 'item', 'ability'].includes(entry.kind)) {
    content = `<button type="button" class="term-link" data-term-kind="${entry.kind}" data-term-id="${escape(entry.id)}" title="查看效果说明">${label}</button>`;
  } else if (kind === 'pokemon') {
    const avatar = renderAvatarHtml({ id: entry?.id || id, en: name, zh }, 'poke-avatar-xs');
    content = entry?.id
      ? `<button type="button" class="term-link term-link-poke" data-pokemon-id="${escape(entry.id)}" title="查看该宝可梦环境统计">${avatar}<span>${label}</span></button>`
      : `<span class="term-link-poke">${avatar}<span>${label}</span></span>`;
  }

  const mismatchBadge = mismatch
    ? `<span class="mismatch-tag" title="上游将此标识放在其他类别槽位；保留原始统计。">〔${category}标识〕</span>`
    : '';

  return `<div class="stat-row"><span class="stat-label">${content}${mismatchBadge}</span><strong class="stat-share">${percent(row.share)}</strong><div class="bar-track"><span class="bar" style="width:${shareWidth}%"></span></div></div>`;
});

export const renderCounters = rows => expand(rows, row => {
  const id = toId(row.name);
  const entry = dictionaries.get(`pokemon:${id}`);
  const en = entry?.en || row.name;
  const zh = row.zh || entry?.zh;
  const label = `${escape(zh || en)}${zh ? ` <small>${escape(en)}</small>` : ''}`;
  const avatar = renderAvatarHtml({ id: entry?.id || id, en, zh }, 'poke-avatar-xs');
  const nameHtml = entry?.id
    ? `<button type="button" class="term-link term-link-poke" data-pokemon-id="${escape(entry.id)}" title="查看该宝可梦环境统计">${avatar}<span>${label}</span></button>`
    : `<span class="term-link-poke">${avatar}<span>${label}</span></span>`;
  const probWidth = Math.max(0, Math.min(100, (row.probability || 0) * 100));
  return `<div class="counter-row"><div class="counter-top"><span class="stat-label">${nameHtml}</span><span class="counter-prob" title="遭遇结果比例">${percent(row.probability)}</span></div><div class="counter-meta"><div class="counter-bar-track"><span class="counter-bar" style="width:${probWidth}%"></span></div><span class="counter-sub"><span title="标准差">±${percent(row.deviation)}</span><span title="加权遭遇次数">n=${row.encounters.toFixed(1)}</span></span></div></div>`;
});
