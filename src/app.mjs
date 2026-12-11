import { renderGlossary } from './glossary.mjs';
import { renderRows, renderCounters, configureNames } from './render.mjs';
import { search } from './search.mjs';
import { renderAvatarHtml, hydrateAvatars } from './avatar.mjs';
import { createTeamBuilder } from './team-builder.mjs';
import { createSpeedTierTool } from './speed-tiers.mjs';
import { createDamageCalcTool } from './damage-calc.mjs';
import {
  availableFormats,
  availableRatings,
  availableSeries,
  availableMonths,
  formatLabel,
  formatExplanation,
  detailBucket
} from './snapshots.mjs';

const $ = id => document.getElementById(id);

let manifest;
let catalog;
let effects = {};
let entries = [];
let currentIndex;
let revision = 0;
let detailRevision = 0;
let selectedPokemon = null;
let selectedGlossary = null;
let retryAfterUpdate = false;
let lastRecoveryAttempt = null;
let initialized = false;
let teamBuilder = null;
let speedTierTool = null;
let damageCalcTool = null;

const chunks = new Map();

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const percent = value => `${(value * 100).toFixed(2)}%`;

const SEARCH_PLACEHOLDERS = {
  pokemon: '中文、English、拼音或首字母（如：赛富豪 / sfh）',
  move: '搜索招式：中文、English、拼音（如：隐形岩 / yxy）',
  item: '搜索道具：中文、English、拼音（如：厚底靴 / hdx）',
  ability: '搜索特性：中文、English、拼音（如：再生力 / zsl）'
};

const LIST_TITLES = {
  move: '招式词典',
  item: '道具词典',
  ability: '特性词典'
};

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Error(body.error || '数据暂不可用，请稍后重试。');
  }
  return response.json();
}

function options(id, values) {
  $(id).replaceChildren(...values.map(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }));
}

function initTheme() {
  const button = $('theme-toggle');
  if (!button) return;
  const apply = theme => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0d1512' : '#102921');
    button.setAttribute('aria-pressed', String(theme === 'dark'));
    button.title = theme === 'dark' ? '切换为浅色主题' : '切换为深色主题';
  };
  apply(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try { localStorage.setItem('smogon-cn-theme', next); } catch {}
  });
}

function syncUrl() {
  if (!initialized) return;
  try {
    const params = new URLSearchParams();
    const kind = $('search-kind').value;
    if (kind && kind !== 'pokemon') params.set('kind', kind);
    if (['pokemon', 'team', 'speed', 'calc'].includes(kind)) {
      if ($('series').value) params.set('series', $('series').value);
      if ($('month').value) params.set('month', $('month').value);
      if ($('format').value) params.set('format', $('format').value);
      if ($('rating').value) params.set('rating', $('rating').value);
      if (kind === 'pokemon' && selectedPokemon) params.set('id', selectedPokemon);
    } else if (selectedGlossary?.kind === kind && selectedGlossary?.id) {
      params.set('id', selectedGlossary.id);
    }
    const team = teamBuilder?.getTeam() || [];
    if (team.length) params.set('team', team.join(','));
    const qs = params.toString();
    const target = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, '', target);
  } catch {}
}

function setKindUi(kind) {
  $('search-kind').value = kind;
  document.querySelectorAll('.kind-tab').forEach(tab => {
    tab.setAttribute('aria-selected', String(tab.dataset.kind === kind));
  });
  $('search').placeholder = SEARCH_PLACEHOLDERS[kind] || SEARCH_PLACEHOLDERS.pokemon;
  const usesSnapshot = ['pokemon', 'team', 'speed', 'calc'].includes(kind);
  const isTool = ['team', 'speed', 'calc'].includes(kind);
  $('snapshot-controls').hidden = !usesSnapshot;
  const metaStrip = document.querySelector('.meta-strip');
  if (metaStrip) metaStrip.hidden = kind !== 'pokemon';
  const searchBox = $('search-box');
  if (searchBox) searchBox.hidden = isTool;
  $('workspace').hidden = isTool;
  $('team-builder').hidden = kind !== 'team';
  $('speed-tiers').hidden = kind !== 'speed';
  $('damage-calc').hidden = kind !== 'calc';
  updateFormatHint();
}

function updateFormatHint() {
  const hint = $('format-hint');
  if (!hint) return;
  const kind = $('search-kind').value;
  if (['team', 'speed', 'calc'].includes(kind)) {
    hint.hidden = true;
    return;
  }
  if (kind !== 'pokemon') {
    hint.hidden = false;
    hint.textContent = '词典模式展示全量中文与英文词条，不随上方快照规则切换。';
    return;
  }
  const format = $('format').value;
  if (!format) {
    hint.hidden = true;
    return;
  }
  const text = formatExplanation(format);
  hint.hidden = !text;
  hint.textContent = text;
}

function updateClearButton() {
  const clear = $('search-clear');
  if (clear) clear.hidden = !$('search').value;
}

function detailSkeleton() {
  return `<div class="skeleton-card" aria-busy="true" aria-label="正在加载详情">
    <div class="skeleton-line skeleton-title"></div>
    <div class="skeleton-line skeleton-sub"></div>
    <div class="skeleton-grid">
      <div class="skeleton-line skeleton-block"></div>
      <div class="skeleton-line skeleton-block"></div>
      <div class="skeleton-line skeleton-block"></div>
      <div class="skeleton-line skeleton-block"></div>
    </div>
  </div>`;
}

function syncListSelection() {
  const kind = $('search-kind').value;
  const activeId = kind === 'pokemon'
    ? selectedPokemon
    : (selectedGlossary?.kind === kind ? selectedGlossary.id : null);
  document.querySelectorAll('#list .pokemon').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.id === activeId && button.dataset.kind === kind));
  });
}

function renderList() {
  const kind = $('search-kind').value;
  const query = $('search').value;
  updateClearButton();

  const stats = new Map(entries.map(entry => [entry.id, entry]));
  const source = kind === 'pokemon'
    ? (query.trim() ? (catalog?.pokemon || []).map(entry => ({ ...entry, ...stats.get(entry.id) })) : entries)
    : catalog?.[kind] || [];

  const filtered = search(source, query);
  const maxUsage = entries[0]?.usage || 1;
  const activeId = kind === 'pokemon'
    ? selectedPokemon
    : (selectedGlossary?.kind === kind ? selectedGlossary.id : null);

  $('count').textContent = `${filtered.length} ${kind === 'pokemon' ? '只' : '项'}`;
  $('list-title').textContent = kind === 'pokemon'
    ? (query.trim() ? '宝可梦名称搜索' : '环境使用率')
    : LIST_TITLES[kind];

  $('list').innerHTML = filtered.length
    ? filtered.map(entry => {
      const rankClass = entry.rank && entry.rank <= 3 ? ` rank-${entry.rank}` : '';
      const barWidth = entry.usage === undefined
        ? 0
        : Math.max(2, Math.min(100, (entry.usage / Math.max(maxUsage, 0.01)) * 100));
      const rightCol = entry.usage === undefined
        ? (kind === 'pokemon' ? '<span class="no-data-tag">无统计</span>' : '')
        : `<span class="usage-col"><span class="usage">${percent(entry.usage)}</span><span class="usage-mini-track" aria-hidden="true"><span class="usage-mini-fill" style="width:${barWidth}%"></span></span></span>`;
      const isSelected = entry.id === activeId;
      const avatarHtml = kind === 'pokemon' ? renderAvatarHtml(entry, 'poke-avatar-sm') : '';
      return `<button type="button" class="pokemon" data-id="${escape(entry.id)}" data-kind="${kind}" aria-pressed="${isSelected}">
        <span class="rank${rankClass}">${entry.rank ? `#${entry.rank}` : ''}</span>
        ${avatarHtml}
        <span class="names"><strong>${escape(entry.zh || entry.en)}</strong><small>${escape(entry.en)}</small></span>
        ${rightCol}
      </button>`;
    }).join('')
    : '<p class="empty">没有匹配结果，试试中文、英文、拼音或首字母。</p>';

  hydrateAvatars($('list'));
  $('list').scrollTop = 0;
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

function updateFilters(preferredFormat, preferredRating) {
  const format = preferredFormat || $('format').value || 'gen9ou';
  const rating = preferredRating !== undefined ? Number(preferredRating) : Number($('rating').value || 1695);
  options(
    'format',
    availableFormats(manifest.snapshots, $('month').value, $('series').value)
      .map(value => [value, formatLabel(value, manifest.formats[value] || value)])
  );
  if ([...$('format').options].some(option => option.value === format)) $('format').value = format;
  const ratings = availableRatings(manifest.snapshots, $('month').value, $('format').value);
  options('rating', ratings.map(value => [value, value === 0 ? '全部分段' : `${value}+`]));
  $('rating').value = ratings.includes(rating) ? rating : ratings.includes(1630) ? 1630 : ratings.at(-1);
  updateFormatHint();
}

function scrollDetailToTop({ scrollMobile = false } = {}) {
  const detail = $('detail');
  if (detail) detail.scrollTop = 0;
  if (scrollMobile && window.matchMedia('(max-width: 820px)').matches) {
    detail?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (!window.matchMedia('(max-width: 820px)').matches) {
    const workspace = $('workspace');
    if (workspace) {
      const rect = workspace.getBoundingClientRect();
      if (rect.top < 64 || rect.top > window.innerHeight * 0.5) {
        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 74), behavior: 'smooth' });
      }
    }
  }
}

function renderGlossaryView(entry, { showReturn = false } = {}) {
  const returnName = selectedPokemon
    ? (entries.find(row => row.id === selectedPokemon)?.zh
      || catalog?.pokemon?.find(row => row.id === selectedPokemon)?.zh
      || selectedPokemon)
    : '';
  const topbar = showReturn
    ? `<div class="detail-topbar"><button type="button" class="back-btn" data-return-pokemon>← 返回 ${escape(returnName)} 统计</button><button type="button" class="back-btn mobile-back-btn" data-scroll-list>↑ 返回列表</button></div>`
    : '<div class="detail-topbar"><button type="button" class="back-btn mobile-back-btn" data-scroll-list>↑ 返回列表</button></div>';

  $('detail').innerHTML = topbar + renderGlossary(entry, effects[entry.kind]?.[entry.id]);
  scrollDetailToTop();
}

async function selectPokemon(id, { scrollToDetail = false } = {}) {
  selectedPokemon = id;
  const version = ++detailRevision;
  syncListSelection();
  syncUrl();
  if (scrollToDetail) scrollDetailToTop({ scrollMobile: true });
  else if ($('detail')) $('detail').scrollTop = 0;

  const stats = entries.find(entry => entry.id === id);
  const name = stats || catalog?.pokemon?.find(entry => entry.id === id);

  if (!stats || !currentIndex) {
    $('detail').innerHTML = `<article class="detail-card">
      <div class="detail-topbar"><button type="button" class="back-btn mobile-back-btn" data-scroll-list>↑ 返回列表</button></div>
      <div class="detail-hero">
        <div class="detail-identity">
          ${renderAvatarHtml(name || { id, en: id }, 'poke-avatar-lg')}
          <div class="detail-title-group">
            <h2>${escape(name?.zh || name?.en || id)}</h2>
            <p class="detail-en">${escape(name?.en || id)}</p>
          </div>
        </div>
      </div>
      <p class="detail-note">当前月份、分级与分段未提供该宝可梦的统计。请尝试切换其他月份、分级或分段查看；无统计不代表被禁止使用。</p>
    </article>`;
    hydrateAvatars($('detail'));
    return;
  }

  $('detail').innerHTML = detailSkeleton();

  try {
    const detail = await fetchDetail(id, currentIndex);
    if (version !== detailRevision) return;
    const entry = entries.find(row => row.id === id);
    if (!entry) return;

    const isLegacy = /^gen[12]/.test(currentIndex.format);
    const groups = [
      { key: 'moves', id: 'sec-moves', title: '常见招式', nav: '招式', kind: 'move' },
      { key: 'items', id: 'sec-items', title: '常见道具', nav: '道具', kind: 'item' },
      { key: 'abilities', id: 'sec-abilities', title: '常见特性', nav: '特性', kind: 'ability' },
      { key: 'teraTypes', id: 'sec-tera', title: '太晶属性', nav: '太晶', kind: 'type' },
      { key: 'spreads', id: 'sec-spreads', title: isLegacy ? '努力值（Showdown 表示）' : '性格与 EV', nav: '性格与 EV', kind: 'spread', wide: true },
      { key: 'teammates', id: 'sec-teammates', title: '常见队友（配队参考）', nav: '队友', kind: 'pokemon' }
    ];

    const ratingLabel = Number(currentIndex.rating) === 0 ? '全部分段' : `${currentIndex.rating}+`;
    const navLinks = [
      ...groups.map(group => `<a href="#${group.id}">${group.nav}</a>`),
      '<a href="#sec-counters">劣势对手</a>'
    ].join('');

    const cardsHtml = groups.map(group => {
      const rows = detail[group.key];
      const countText = rows?.length ? `${rows.length} 项` : '';
      const body = rows?.length
        ? renderRows(rows, { legacySpreads: group.key === 'spreads' && isLegacy, kind: group.kind })
        : '<p class="detail-note">此快照未提供该项统计。</p>';
      return `<section id="${group.id}" class="stat-group${group.wide ? ' stat-group-wide' : ''}">
        <div class="stat-group-head"><h3>${group.title}</h3>${countText ? `<span class="stat-group-count">${countText}</span>` : ''}</div>
        ${body}
      </section>`;
    }).join('');

    const countersCount = detail.counters?.length ? `${detail.counters.length} 项` : '';
    const countersHtml = `<section id="sec-counters" class="stat-group">
      <div class="stat-group-head"><h3>劣势对手</h3>${countersCount ? `<span class="stat-group-count">${countersCount}</span>` : ''}</div>
      ${detail.counters?.length ? renderCounters(detail.counters) : '<p class="detail-note">此快照未提供该项统计。</p>'}
      <p class="detail-note">劣势对手统计来自历史遭遇，不等同于单挑胜率；chaos 未提供 KO 与换出比例的拆分。EV 顺序：HP / Atk / Def / SpA / SpD / Spe。</p>
    </section>`;

    const generatedText = currentIndex.generatedAt && !Number.isNaN(Date.parse(currentIndex.generatedAt))
      ? new Date(currentIndex.generatedAt).toLocaleString('zh-CN')
      : currentIndex.generatedAt;

    const inTeam = (teamBuilder?.getTeam() || []).includes(entry.id);
    const teamBtnLabel = inTeam ? '✓ 已在互动配队（查看图谱）' : '＋ 加入互动配队';

    $('detail').innerHTML = `<article class="detail-card">
      <div class="detail-topbar"><button type="button" class="back-btn mobile-back-btn" data-scroll-list>↑ 返回列表</button></div>
      <div class="detail-hero">
        <div class="detail-identity">
          ${renderAvatarHtml(entry, 'poke-avatar-lg')}
          <div class="detail-title-group">
            <h2>${escape(entry.zh || entry.en)}</h2>
            <p class="detail-en">${escape(entry.en)}</p>
            <div class="detail-badges">
              <span class="meta-badge meta-badge-accent">${escape(formatLabel(currentIndex.format, manifest.formats[currentIndex.format]))}</span>
              <span class="meta-badge">${escape(currentIndex.month)}</span>
              <span class="meta-badge">${escape(ratingLabel)}</span>
              <button type="button" class="team-cta-btn${inTeam ? ' is-in' : ''}" data-add-team-id="${escape(entry.id)}">${teamBtnLabel}</button>
            </div>
          </div>
        </div>
        <div class="metrics">
          <div class="metric-box"><strong>${percent(entry.usage)}</strong><span>加权使用率</span></div>
          <div class="metric-box"><strong>#${entry.rank}</strong><span>环境排名</span></div>
        </div>
      </div>
      <nav class="section-nav" aria-label="详情分区导航">${navLinks}</nav>
      <div class="detail-grid">${cardsHtml}${countersHtml}</div>
      <p class="detail-note detail-footer-note">${currentIndex.demo ? '演示快照 · 非真实环境数据' : `来源：Smogon 官方月度统计 · 导入时间 ${escape(generatedText)}`}</p>
    </article>`;
    hydrateAvatars($('detail'));
    $('detail').scrollTop = 0;

    if (scrollToDetail) {
      scrollDetailToTop({ scrollMobile: true });
    }
  } catch (error) {
    if (version === detailRevision) {
      $('detail').innerHTML = `<p class="empty empty-error">${escape(error.message)}</p>`;
    }
  }
}

async function load() {
  const previousEntries = entries;
  const previousIndex = currentIndex;
  const version = ++revision;
  ++detailRevision;
  $('status').textContent = '正在加载环境数据…';
  $('retry-btn').hidden = true;

  const snapshot = manifest.snapshots.find(
    item => item.month === $('month').value && item.format === $('format').value && String(item.rating) === $('rating').value
  );
  if (!snapshot) {
    $('status').textContent = '该组合暂无数据，请选择其他月份、规则或分段。';
    return;
  }

  try {
    const index = await json(`${snapshot.directory}/index.json`);
    if (version !== revision) return;
    retryAfterUpdate = false;
    currentIndex = { ...snapshot, ...index };
    entries = index.pokemon;

    const ratingLabel = Number(snapshot.rating) === 0 ? '全部分段' : `${snapshot.rating}+`;
    const metaStrip = document.querySelector('.meta-strip');
    if (metaStrip) metaStrip.classList.toggle('is-demo', Boolean(index.demo));

    $('notice').textContent = index.demo
      ? '当前为演示数据，数值不代表真实天梯环境。'
      : `Smogon 官方月度统计 · ${snapshot.month} · ${formatLabel(snapshot.format, manifest.formats[snapshot.format])} · ${ratingLabel}。中文来自 PokéAPI，未收录保留英文。`;

    renderList();
    $('status').textContent = `${index.demo ? '演示快照' : '月度快照'} · ${entries.length} 只宝可梦`;
    updateFormatHint();
    syncUrl();

    if ($('search-kind').value === 'pokemon' && (selectedPokemon || entries.length)) {
      selectPokemon(selectedPokemon || entries[0].id);
    } else if ($('search-kind').value === 'team') {
      void teamBuilder?.onSnapshotChange();
    } else if ($('search-kind').value === 'speed') {
      void speedTierTool?.render();
    } else if ($('search-kind').value === 'calc') {
      damageCalcTool?.onSnapshotChange();
    }
  } catch (error) {
    if (version === revision) {
      retryAfterUpdate = true;
      entries = previousEntries;
      currentIndex = previousIndex;
      renderList();
      $('status').textContent = error.message;
      $('retry-btn').hidden = false;
    }
  }
}

function switchKind(kind) {
  if ($('search-kind').value === kind) return;
  setKindUi(kind);
  ++detailRevision;
  if (kind === 'team') {
    void teamBuilder?.render();
    syncUrl();
    return;
  }
  if (kind === 'speed') {
    void speedTierTool?.render();
    syncUrl();
    return;
  }
  if (kind === 'calc') {
    void damageCalcTool?.render();
    syncUrl();
    return;
  }
  $('detail').replaceChildren();
  renderList();
  if (kind === 'pokemon') {
    if (selectedPokemon || entries.length) selectPokemon(selectedPokemon || entries[0].id);
  } else {
    const list = catalog?.[kind] || [];
    const target = selectedGlossary?.kind === kind
      ? list.find(item => item.id === selectedGlossary.id)
      : list[0];
    if (target) {
      selectedGlossary = { kind, id: target.id };
      syncListSelection();
      renderGlossaryView(target);
    }
  }
  syncUrl();
}

$('detail').addEventListener('click', event => {
  const navLink = event.target.closest('.section-nav a[href^="#"]');
  if (navLink) {
    const target = $(navLink.getAttribute('href').slice(1));
    if (target) {
      event.preventDefault();
      const detail = $('detail');
      if (!window.matchMedia('(max-width: 820px)').matches && detail) {
        const offset = target.getBoundingClientRect().top - detail.getBoundingClientRect().top + detail.scrollTop - 12;
        detail.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    return;
  }

  const addTeamBtn = event.target.closest('button[data-add-team-id]');
  if (addTeamBtn && teamBuilder) {
    const targetId = addTeamBtn.dataset.addTeamId;
    if (!teamBuilder.getTeam().includes(targetId)) {
      teamBuilder.addMember(targetId);
    }
    switchKind('team');
    return;
  }

  const term = event.target.closest('button[data-term-id]');
  if (term) {
    const entry = catalog?.[term.dataset.termKind]?.find(row => row.id === term.dataset.termId);
    if (!entry) return;
    ++detailRevision;
    renderGlossaryView(entry, { showReturn: Boolean(selectedPokemon && $('search-kind').value === 'pokemon') });
    return;
  }

  const pokeLink = event.target.closest('button[data-pokemon-id]');
  if (pokeLink) {
    const targetId = pokeLink.dataset.pokemonId;
    if ($('search-kind').value !== 'pokemon') setKindUi('pokemon');
    if ($('search').value) {
      $('search').value = '';
      renderList();
    }
    selectPokemon(targetId, { scrollToDetail: true });
    return;
  }

  if (event.target.closest('[data-return-pokemon]') && selectedPokemon) {
    selectPokemon(selectedPokemon);
    return;
  }

  if (event.target.closest('[data-scroll-list]')) {
    $('results-pane')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

document.querySelectorAll('.kind-tab').forEach(tab => {
  tab.addEventListener('click', () => switchKind(tab.dataset.kind));
});

$('search-kind').addEventListener('change', () => switchKind($('search-kind').value));

$('search').addEventListener('input', renderList);

$('search-clear').addEventListener('click', () => {
  $('search').value = '';
  renderList();
  $('search').focus();
});

$('retry-btn').addEventListener('click', () => { void load(); });

document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const tag = document.activeElement?.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      event.preventDefault();
      const target = $('search-kind').value === 'team'
        ? document.querySelector('.tb-picker-input')
        : $('search');
      target?.focus();
      target?.select?.();
    }
  } else if (event.key === 'Escape' && document.activeElement === $('search') && $('search').value) {
    $('search').value = '';
    renderList();
  }
});

$('list').addEventListener('click', event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  if (button.dataset.kind === 'pokemon') {
    selectPokemon(button.dataset.id, { scrollToDetail: true });
  } else {
    ++detailRevision;
    const entry = catalog[button.dataset.kind]?.find(item => item.id === button.dataset.id);
    if (!entry) return;
    selectedGlossary = { kind: button.dataset.kind, id: entry.id };
    syncListSelection();
    syncUrl();
    renderGlossaryView(entry);
    if (window.matchMedia('(max-width: 820px)').matches) {
      $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
});

async function showUpdateStatus() {
  const pill = $('update-pill');
  const label = $('update-status');
  try {
    const state = await json('/api/update-status');
    const date = value => new Date(value).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    const fullDate = value => new Date(value).toLocaleString('zh-CN');

    let shortText = '每日自动检查';
    let fullText = '启动时自动检查新记录；持续运行时每 24 小时再检查一次。';
    let pillState = 'idle';

    if (state.running) {
      shortText = '后台同步中…';
      fullText = '正在后台检查并同步新记录，现有数据可继续浏览。';
      pillState = 'running';
    } else if (state.error) {
      shortText = '自动更新异常';
      fullText = `上次自动更新失败：${state.error}。现有数据保留，将在下次检查重试。`;
      pillState = 'error';
    } else if (state.lastSuccessAt) {
      shortText = `已更新 ${date(state.lastSuccessAt)}`;
      fullText = `最近自动更新完成：${fullDate(state.lastSuccessAt)}。刷新页面可加载最新目录。`;
      pillState = 'ok';
    }

    if (state.nextCheckAt) {
      fullText += ` 下次检查：${fullDate(state.nextCheckAt)}。`;
    }

    label.textContent = shortText;
    if (pill) {
      pill.dataset.state = pillState;
      pill.title = fullText;
    }

    if (retryAfterUpdate && !state.running && state.lastFinishedAt && lastRecoveryAttempt !== state.lastFinishedAt) {
      lastRecoveryAttempt = state.lastFinishedAt;
      retryAfterUpdate = false;
      await load();
    }
  } catch {
    label.textContent = '更新状态不可用';
    if (pill) {
      pill.dataset.state = 'error';
      pill.title = '自动更新状态暂不可用，请确认已启动最新版本的本地服务。';
    }
  }
}

initTheme();
void showUpdateStatus();
setInterval(showUpdateStatus, 15000);

try {
  [manifest, catalog, effects] = await Promise.all([
    json('/api/manifest'),
    json('/public/data/catalog.json'),
    json('/public/data/effects.json').catch(() => ({}))
  ]);
  configureNames(catalog);

  const available = await json('/public/data/available-snapshots.json');
  const localKeys = new Set(manifest.snapshots.map(row => `${row.month}/${row.format}/${row.rating}`));
  for (const row of available.snapshots) {
    if (!localKeys.has(`${row.month}/${row.format}/${row.rating}`)) {
      manifest.snapshots.push({
        ...row,
        remote: true,
        directory: `/api/stats/${row.month}/${row.format}-${row.rating}`
      });
      manifest.formats[row.format] = row.label;
    }
  }

  const params = new URLSearchParams(location.search);
  const initialKind = ['pokemon', 'team', 'speed', 'calc', 'move', 'item', 'ability'].includes(params.get('kind')) ? params.get('kind') : 'pokemon';
  const initialId = params.get('id');
  const initialTeam = (params.get('team') || '').split(',').map(v => v.trim()).filter(Boolean);

  teamBuilder = createTeamBuilder({
    container: $('team-builder'),
    getEntries: () => entries,
    getCatalog: () => catalog,
    getCurrentIndex: () => currentIndex,
    fetchDetail,
    onTeamChange: () => syncUrl(),
    onInspectPokemon: id => {
      selectedPokemon = id;
      switchKind('pokemon');
    }
  });
  if (initialTeam.length) teamBuilder.setTeam(initialTeam);

  speedTierTool = createSpeedTierTool({
    container: $('speed-tiers'),
    getEntries: () => entries,
    getCatalog: () => catalog,
    getCurrentIndex: () => currentIndex,
    getSelectedPokemon: () => selectedPokemon
  });

  damageCalcTool = createDamageCalcTool({
    container: $('damage-calc'),
    getEntries: () => entries,
    getCatalog: () => catalog,
    getCurrentIndex: () => currentIndex,
    fetchDetail,
    getSelectedPokemon: () => selectedPokemon
  });

  const seriesList = availableSeries(manifest.snapshots);
  options('series', seriesList.map(value => [
    value,
    value === 'champions' ? 'Champions' : value === 'other' ? '其他规则' : `第 ${value.slice(3)} 世代`
  ]));
  if (params.get('series') && seriesList.includes(params.get('series'))) {
    $('series').value = params.get('series');
  }

  function updateMonths(preferredMonth) {
    const previous = preferredMonth || $('month').value;
    const months = availableMonths(manifest.snapshots, $('series').value);
    options('month', months.map(value => [value, value]));
    if (months.includes(previous)) $('month').value = previous;
  }

  updateMonths(params.get('month'));
  updateFilters(params.get('format'), params.get('rating') ?? undefined);

  $('series').addEventListener('change', () => {
    updateMonths();
    updateFilters();
    load();
  });
  ['month', 'format'].forEach(id => $(id).addEventListener('change', () => {
    updateFilters();
    load();
  }));
  $('rating').addEventListener('change', load);

  setKindUi(initialKind);
  if (initialKind === 'pokemon' && initialId) {
    selectedPokemon = initialId;
  } else if (initialKind !== 'pokemon' && initialId) {
    selectedGlossary = { kind: initialKind, id: initialId };
  }

  initialized = true;
  await load();

  if (initialKind === 'team') {
    await teamBuilder.render();
  } else if (initialKind === 'speed') {
    await speedTierTool.render();
  } else if (initialKind === 'calc') {
    await damageCalcTool.render();
  } else if (initialKind !== 'pokemon') {
    const list = catalog?.[initialKind] || [];
    const target = list.find(item => item.id === initialId) || list[0];
    if (target) {
      selectedGlossary = { kind: initialKind, id: target.id };
      syncListSelection();
      renderGlossaryView(target);
    }
  }
} catch (error) {
  $('status').textContent = error.message;
  $('retry-btn').hidden = false;
}
