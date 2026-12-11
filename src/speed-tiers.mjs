import { search } from './search.mjs';
import { renderAvatarHtml, hydrateAvatars } from './avatar.mjs';
import {
  BENCHMARK_MODES,
  TYPES_ZH,
  buildSpeedTiers,
  calcEffectiveSpeed,
  genFromFormat,
  loadSmogonCalc,
  resolveCalcSpecies
} from './calc-engine.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

export function createSpeedTierTool({
  container,
  getEntries,
  getCatalog,
  getCurrentIndex,
  getSelectedPokemon
}) {
  let calc = null;
  let state = {
    pokemonId: '',
    level: 100,
    ev: 252,
    iv: 31,
    natureMod: 1.1,
    boost: 0,
    scarf: false,
    tailwind: false,
    abilityDouble: false,
    protoBoost: false,
    paralyzed: false,
    ironBall: false,
    modes: ['scarf', 'maxPlus', 'max', 'zero'],
    filter: ''
  };

  function buildLookup() {
    const map = new Map();
    for (const row of (getCatalog()?.pokemon || [])) map.set(row.id, { ...row });
    for (const row of (getEntries() || [])) map.set(row.id, { ...(map.get(row.id) || {}), ...row });
    return map;
  }

  function pickDefaultPokemon(genNum, lookup) {
    const entries = getEntries() || [];
    const preferred = [getSelectedPokemon?.(), ...entries.map(e => e.id)].filter(Boolean);
    for (const id of preferred) {
      const info = lookup.get(id);
      if (info && resolveCalcSpecies(calc, genNum, info)) return id;
    }
    return 'gholdengo';
  }

  function renderResultsOnly(shell, genNum, lookup) {
    const entries = getEntries() || [];
    const current = lookup.get(state.pokemonId) || { id: state.pokemonId, en: state.pokemonId };
    const speedInfo = calcEffectiveSpeed({
      calc,
      genNum,
      speciesName: current,
      level: state.level,
      iv: state.iv,
      ev: state.ev,
      natureMod: state.natureMod,
      boost: state.boost,
      scarf: state.scarf,
      tailwind: state.tailwind,
      abilityDouble: state.abilityDouble,
      protoBoost: state.protoBoost,
      paralyzed: state.paralyzed,
      ironBall: state.ironBall
    });

    const kpiBox = shell.querySelector('[data-st-kpi]');
    const ladderBox = shell.querySelector('[data-st-ladder]');
    if (!speedInfo) {
      kpiBox.innerHTML = '<p class="empty">当前世代计算库暂未收录该形态的种族值，请选择其他宝可梦。</p>';
      ladderBox.innerHTML = '';
      return;
    }

    const allRows = buildSpeedTiers({
      calc,
      genNum,
      userSpeed: speedInfo.effectiveSpe,
      snapshotEntries: entries,
      pokemonLookup: lookup,
      level: state.level,
      limit: 40,
      modes: state.modes
    });

    const filteredRows = state.filter.trim()
      ? search(allRows, state.filter)
      : allRows;

    const fasterCount = allRows.filter(r => r.relation === 'faster').length;
    const slowerCount = allRows.filter(r => r.relation === 'slower').length;
    const nextFaster = [...allRows].reverse().find(r => r.speed > speedInfo.effectiveSpe);

    const typeBadges = speedInfo.types
      .map(t => `<span class="type-badge type-${String(t).toLowerCase()}">${escape(TYPES_ZH[t] || t)}</span>`)
      .join('');

    const modChips = speedInfo.modifiers.length
      ? speedInfo.modifiers.map(m => `<span class="meta-badge meta-badge-accent">${escape(m)}</span>`).join('')
      : '<span class="meta-badge">无额外倍率</span>';

    kpiBox.innerHTML = `
      <div class="st-mon-summary">
        ${renderAvatarHtml(current, 'poke-avatar-lg')}
        <div class="st-mon-meta">
          <strong>${escape(current.zh || current.en)}</strong>
          <small>${escape(current.en || current.id)} · 速度种族值 <b>${speedInfo.baseSpe}</b></small>
          <div class="detail-badges">${typeBadges}</div>
        </div>
      </div>
      <div class="st-kpi-grid">
        <div class="st-kpi-main">
          <span>最终实数速度</span>
          <strong>${speedInfo.effectiveSpe}</strong>
        </div>
        <div class="st-kpi-sub">
          <span>面板速度</span>
          <strong>${speedInfo.rawSpe}</strong>
        </div>
      </div>
      <div class="st-mod-row">${modChips}</div>
      <p class="detail-note">${nextFaster
        ? `下一个更快的基准：<strong>${escape(nextFaster.zh || nextFaster.en)}（${escape(nextFaster.modeLabel)}，${nextFaster.speed}）</strong>，需再提高 <strong>${nextFaster.speed - speedInfo.effectiveSpe + 1}</strong> 点速度以超速。`
        : '已超过当前勾选基准中的所有环境热门配置。'}（当前基准共 ${allRows.length} 项：快于我方 ${fasterCount} / 慢于我方 ${slowerCount}）</p>
    `;
    hydrateAvatars(kpiBox);

    // Insert user marker line at the exact sorted position
    let insertedMarker = false;
    const markerHtml = `
      <div class="st-row st-row-self">
        <span class="st-speed-num">${speedInfo.effectiveSpe}</span>
        <span class="st-self-label">▶ 我方当前速度：${escape(current.zh || current.en)}（面板 ${speedInfo.rawSpe}）</span>
        <span class="st-delta st-delta-self">基准线</span>
      </div>
    `;

    const rowHtml = [];
    for (const row of filteredRows) {
      if (!insertedMarker && row.speed < speedInfo.effectiveSpe) {
        rowHtml.push(markerHtml);
        insertedMarker = true;
      }
      const deltaText = row.delta === 0
        ? '同速'
        : row.delta > 0
          ? `快 ${row.delta}`
          : `慢 ${Math.abs(row.delta)}`;
      rowHtml.push(`
        <div class="st-row st-row-${row.relation}">
          <span class="st-speed-num">${row.speed}</span>
          <span class="st-mon-cell">
            ${renderAvatarHtml(row, 'poke-avatar-xs')}
            <span class="st-mon-names">
              <strong>${escape(row.zh || row.en)}</strong>
              <small>${escape(row.en)} · 种族 ${row.baseSpe}</small>
            </span>
          </span>
          <span class="st-mode-tag st-mode-${row.modeId}">${escape(row.modeLabel)}</span>
          <span class="st-delta st-delta-${row.relation}">${deltaText}</span>
        </div>
      `);
    }
    if (!insertedMarker) rowHtml.push(markerHtml);

    ladderBox.innerHTML = filteredRows.length || !state.filter.trim()
      ? rowHtml.join('')
      : '<p class="empty">没有匹配的速度线条目，请调整筛选词或勾选更多配置基准。</p>';
    hydrateAvatars(ladderBox);
  }

  async function render() {
    container.innerHTML = '<div class="empty">正在加载速度线计算引擎…</div>';
    try {
      calc = await loadSmogonCalc();
    } catch (error) {
      container.innerHTML = `<div class="empty empty-error">${escape(error.message)}</div>`;
      return;
    }

    const lookup = buildLookup();
    const genNum = genFromFormat(getCurrentIndex()?.format);
    if (!state.pokemonId || !resolveCalcSpecies(calc, genNum, lookup.get(state.pokemonId) || state.pokemonId)) {
      state.pokemonId = pickDefaultPokemon(genNum, lookup);
    }

    const current = lookup.get(state.pokemonId) || { id: state.pokemonId, en: state.pokemonId };
    container.replaceChildren();

    const shell = document.createElement('div');
    shell.className = 'st-shell';
    shell.innerHTML = `
      <section class="st-panel st-config-card" aria-label="我方速度配置">
        <div class="st-card-head">
          <h2>速度线计算</h2>
          <span class="meta-badge">第 ${genNum} 世代机制</span>
        </div>

        <div class="calc-picker" data-st-picker>
          <label class="control-field">
            <span>选择宝可梦</span>
            <input type="search" class="calc-picker-input" value="${escape(current.zh ? `${current.zh} (${current.en})` : current.en)}" placeholder="输入中文、English、拼音或首字母" autocomplete="off">
          </label>
          <div class="tb-picker-dropdown" hidden></div>
        </div>

        <div class="st-kpi-wrap" data-st-kpi></div>

        <div class="st-controls-grid">
          <div class="st-field-row">
            <label>等级</label>
            <div class="st-inline">
              <button type="button" class="st-pill${state.level === 100 ? ' is-active' : ''}" data-st-lv="100">Lv.100</button>
              <button type="button" class="st-pill${state.level === 50 ? ' is-active' : ''}" data-st-lv="50">Lv.50</button>
              <input type="number" class="st-num" data-st-input="level" min="1" max="100" value="${state.level}">
            </div>
          </div>

          <div class="st-field-row">
            <label>速度努力值 (EV)</label>
            <div class="st-inline">
              <input type="range" class="st-range" data-st-range="ev" min="0" max="252" step="4" value="${state.ev}">
              <input type="number" class="st-num" data-st-input="ev" min="0" max="252" value="${state.ev}">
              <button type="button" class="st-pill" data-st-ev="0">0</button>
              <button type="button" class="st-pill" data-st-ev="252">252</button>
            </div>
          </div>

          <div class="st-field-row">
            <label>速度个体值 (IV)</label>
            <div class="st-inline">
              <input type="number" class="st-num" data-st-input="iv" min="0" max="31" value="${state.iv}">
              <button type="button" class="st-pill${state.iv === 0 ? ' is-active' : ''}" data-st-iv="0">0 IV</button>
              <button type="button" class="st-pill${state.iv === 31 ? ' is-active' : ''}" data-st-iv="31">31 IV</button>
            </div>
          </div>

          <div class="st-field-row">
            <label>性格修正</label>
            <div class="st-inline">
              <button type="button" class="st-pill${state.natureMod === 0.9 ? ' is-active' : ''}" data-st-nat="0.9">减速 -10%</button>
              <button type="button" class="st-pill${state.natureMod === 1 ? ' is-active' : ''}" data-st-nat="1">无修正</button>
              <button type="button" class="st-pill${state.natureMod === 1.1 ? ' is-active' : ''}" data-st-nat="1.1">加速 +10%</button>
            </div>
          </div>

          <div class="st-field-row">
            <label>能力等级变化</label>
            <select class="st-select" data-st-select="boost">
              ${Array.from({ length: 13 }, (_, i) => 6 - i).map(v => `<option value="${v}"${v === state.boost ? ' selected' : ''}>${v > 0 ? `+${v}` : v === 0 ? '0（无变化）' : v}</option>`).join('')}
            </select>
          </div>

          <div class="st-field-row">
            <label>道具 / 场地 / 状态修正</label>
            <div class="st-toggles">
              <label class="calc-chip"><input type="checkbox" data-st-flag="scarf"${state.scarf ? ' checked' : ''}><span>讲究围巾 ×1.5</span></label>
              <label class="calc-chip"><input type="checkbox" data-st-flag="tailwind"${state.tailwind ? ' checked' : ''}><span>顺风 ×2</span></label>
              <label class="calc-chip"><input type="checkbox" data-st-flag="abilityDouble"${state.abilityDouble ? ' checked' : ''}><span>特性翻倍 ×2</span></label>
              <label class="calc-chip"><input type="checkbox" data-st-flag="protoBoost"${state.protoBoost ? ' checked' : ''}><span>古代/夸克 ×1.5</span></label>
              <label class="calc-chip"><input type="checkbox" data-st-flag="paralyzed"${state.paralyzed ? ' checked' : ''}><span>麻痹</span></label>
              <label class="calc-chip"><input type="checkbox" data-st-flag="ironBall"${state.ironBall ? ' checked' : ''}><span>黑色铁球 ×0.5</span></label>
            </div>
          </div>
        </div>
      </section>

      <section class="st-panel st-ladder-card" aria-label="环境速度线对照表">
        <div class="st-ladder-head">
          <div>
            <h2>当前环境速度线（Top 40）</h2>
          </div>
          <input type="search" class="st-ladder-filter" data-st-filter value="${escape(state.filter)}" placeholder="筛选环境宝可梦（中文 / English / 拼音）" autocomplete="off">
        </div>
        <div class="st-mode-bar">
          ${BENCHMARK_MODES.map(m => `<label class="calc-chip"><input type="checkbox" data-st-mode="${m.id}"${state.modes.includes(m.id) ? ' checked' : ''}><span>${m.label}</span></label>`).join('')}
        </div>
        <div class="st-ladder-list" data-st-ladder></div>
      </section>
    `;

    // Wire Pokémon searchable picker
    const pickerWrap = shell.querySelector('[data-st-picker]');
    const pickerInput = pickerWrap.querySelector('.calc-picker-input');
    const dropdown = pickerWrap.querySelector('.tb-picker-dropdown');

    const populateDropdown = query => {
      const allMons = [...lookup.values()].sort((a, b) => (b.usage ?? -1) - (a.usage ?? -1));
      const trimmed = query.trim();
      const hits = (trimmed ? search(allMons, trimmed) : allMons)
        .filter(entry => resolveCalcSpecies(calc, genNum, entry))
        .slice(0, 14);
      dropdown.replaceChildren();
      if (!hits.length) {
        dropdown.innerHTML = '<div class="tb-picker-empty">没有匹配的宝可梦</div>';
        return;
      }
      for (const entry of hits) {
        const sp = resolveCalcSpecies(calc, genNum, entry);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tb-picker-item';
        btn.innerHTML = `${renderAvatarHtml(entry, 'poke-avatar-sm')}<span class="tb-picker-text"><strong>${escape(entry.zh || entry.en)}</strong><small>${escape(entry.en)} · 速度种族 ${sp.baseStats.spe}</small></span>`;
        btn.addEventListener('click', () => {
          state.pokemonId = entry.id;
          pickerInput.value = entry.zh ? `${entry.zh} (${entry.en})` : entry.en;
          dropdown.hidden = true;
          renderResultsOnly(shell, genNum, lookup);
        });
        dropdown.appendChild(btn);
      }
      hydrateAvatars(dropdown);
    };

    pickerInput.addEventListener('focus', () => {
      pickerInput.select();
      populateDropdown('');
      dropdown.hidden = false;
    });
    pickerInput.addEventListener('input', () => {
      populateDropdown(pickerInput.value);
      dropdown.hidden = false;
    });
    pickerWrap.addEventListener('focusout', event => {
      if (!pickerWrap.contains(event.relatedTarget)) {
        setTimeout(() => { dropdown.hidden = true; }, 120);
      }
    });

    // Wire numeric & button controls
    const syncAndRender = () => renderResultsOnly(shell, genNum, lookup);

    shell.querySelectorAll('[data-st-lv]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.level = Number(btn.dataset.stLv);
        shell.querySelector('[data-st-input="level"]').value = state.level;
        shell.querySelectorAll('[data-st-lv]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.stLv) === state.level));
        syncAndRender();
      });
    });

    shell.querySelector('[data-st-input="level"]').addEventListener('input', e => {
      state.level = Math.max(1, Math.min(100, Number(e.target.value) || 100));
      shell.querySelectorAll('[data-st-lv]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.stLv) === state.level));
      syncAndRender();
    });

    const evRange = shell.querySelector('[data-st-range="ev"]');
    const evInput = shell.querySelector('[data-st-input="ev"]');
    evRange.addEventListener('input', () => {
      state.ev = Number(evRange.value);
      evInput.value = state.ev;
      syncAndRender();
    });
    evInput.addEventListener('input', () => {
      state.ev = Math.max(0, Math.min(252, Number(evInput.value) || 0));
      evRange.value = state.ev;
      syncAndRender();
    });
    shell.querySelectorAll('[data-st-ev]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.ev = Number(btn.dataset.stEv);
        evRange.value = state.ev;
        evInput.value = state.ev;
        syncAndRender();
      });
    });

    const ivInput = shell.querySelector('[data-st-input="iv"]');
    ivInput.addEventListener('input', () => {
      state.iv = Math.max(0, Math.min(31, Number(ivInput.value) || 0));
      shell.querySelectorAll('[data-st-iv]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.stIv) === state.iv));
      syncAndRender();
    });
    shell.querySelectorAll('[data-st-iv]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.iv = Number(btn.dataset.stIv);
        ivInput.value = state.iv;
        shell.querySelectorAll('[data-st-iv]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.stIv) === state.iv));
        syncAndRender();
      });
    });

    shell.querySelectorAll('[data-st-nat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.natureMod = Number(btn.dataset.stNat);
        shell.querySelectorAll('[data-st-nat]').forEach(b => b.classList.toggle('is-active', Number(b.dataset.stNat) === state.natureMod));
        syncAndRender();
      });
    });

    shell.querySelector('[data-st-select="boost"]').addEventListener('change', e => {
      state.boost = Number(e.target.value);
      syncAndRender();
    });

    shell.querySelectorAll('[data-st-flag]').forEach(cb => {
      cb.addEventListener('change', () => {
        state[cb.dataset.stFlag] = cb.checked;
        syncAndRender();
      });
    });

    shell.querySelectorAll('[data-st-mode]').forEach(cb => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.stMode;
        if (cb.checked && !state.modes.includes(id)) state.modes.push(id);
        else if (!cb.checked) state.modes = state.modes.filter(m => m !== id);
        syncAndRender();
      });
    });

    shell.querySelector('[data-st-filter]').addEventListener('input', e => {
      state.filter = e.target.value;
      syncAndRender();
    });

    container.appendChild(shell);
    renderResultsOnly(shell, genNum, lookup);
  }

  return {
    render,
    setPokemon(id) {
      state.pokemonId = id;
    }
  };
}
