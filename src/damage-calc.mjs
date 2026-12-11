import { search, toId } from './search.mjs';
import { renderAvatarHtml, hydrateAvatars } from './avatar.mjs';
import {
  NATURES_INFO,
  STATUS_OPTIONS,
  TYPES_ZH,
  buildPresetFromDetail,
  genFromFormat,
  loadSmogonCalc,
  resolveCalcSpecies,
  runDamageCalc
} from './calc-engine.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const STATS_META = [
  { key: 'hp', label: 'HP' },
  { key: 'atk', label: '攻击' },
  { key: 'def', label: '防御' },
  { key: 'spa', label: '特攻' },
  { key: 'spd', label: '特防' },
  { key: 'spe', label: '速度' }
];

const WEATHERS = [
  { value: '', label: '无天气' },
  { value: 'Sun', label: '晴天' },
  { value: 'Rain', label: '雨天' },
  { value: 'Sand', label: '沙暴' },
  { value: 'Snow', label: '雪天' }
];

const TERRAINS = [
  { value: '', label: '无场地' },
  { value: 'Electric', label: '电气场地' },
  { value: 'Grassy', label: '青草场地' },
  { value: 'Psychic', label: '精神场地' },
  { value: 'Misty', label: '薄雾场地' }
];

const CAT_ZH = { Physical: '物理', Special: '特殊', Status: '变化' };

function defaultSide(species = 'Gholdengo', id = 'gholdengo') {
  return {
    species,
    id,
    level: 100,
    nature: 'Timid',
    ability: '',
    item: '',
    teraType: 'Steel',
    isTera: false,
    status: '',
    evs: { hp: 0, atk: 0, def: 0, spa: 252, spd: 4, spe: 252 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    boosts: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: ['Make It Rain', 'Shadow Ball', 'Focus Blast', 'Nasty Plot']
  };
}

export function createDamageCalcTool({
  container,
  getEntries,
  getCatalog,
  getCurrentIndex,
  fetchDetail,
  getSelectedPokemon
}) {
  let calc = null;
  let initialized = false;
  let genNum = 9;
  let activeMoveIndex = 0;
  let attacker = defaultSide('Gholdengo', 'gholdengo');
  let defender = defaultSide('Corviknight', 'corviknight');
  let field = {
    gameType: 'Singles',
    weather: '',
    terrain: '',
    isCrit: false,
    reflect: false,
    lightScreen: false,
    auroraVeil: false,
    stealthRock: false,
    spikes: 0,
    helpingHand: false
  };

  function buildCatalogMaps() {
    const cat = getCatalog() || {};
    const pokemon = new Map();
    for (const row of (cat.pokemon || [])) pokemon.set(row.id, { ...row });
    for (const row of (getEntries() || [])) pokemon.set(row.id, { ...(pokemon.get(row.id) || {}), ...row });

    const moves = new Map();
    for (const row of (cat.move || [])) {
      moves.set(row.id, row);
      if (row.en) moves.set(toId(row.en), row);
    }
    const items = new Map();
    for (const row of (cat.item || [])) {
      items.set(row.id, row);
      if (row.en) items.set(toId(row.en), row);
    }
    const abilities = new Map();
    for (const row of (cat.ability || [])) {
      abilities.set(row.id, row);
      if (row.en) abilities.set(toId(row.en), row);
    }
    return { pokemon, moves, items, abilities };
  }

  function zhLabel(map, enName) {
    if (!enName) return '';
    const entry = map.get(toId(enName));
    return entry?.zh ? `${entry.zh} (${entry.en || enName})` : enName;
  }

  function zhShort(map, enName) {
    if (!enName) return '';
    const entry = map.get(toId(enName));
    return entry?.zh || enName;
  }

  async function loadSnapshotPreset(sideKey, pokemonId) {
    const maps = buildCatalogMaps();
    const entry = maps.pokemon.get(pokemonId) || { id: pokemonId, en: pokemonId };
    const idx = getCurrentIndex();
    let detail = null;
    if (idx && (getEntries() || []).some(e => e.id === pokemonId)) {
      try {
        detail = await fetchDetail(pokemonId, idx);
      } catch {}
    }
    const preset = buildPresetFromDetail(calc, genNum, entry, detail);
    if (sideKey === 'attacker') {
      attacker = preset;
      activeMoveIndex = 0;
    } else {
      defender = preset;
    }
  }

  async function initDefaultsIfNeeded() {
    if (initialized) return;
    initialized = true;
    genNum = genFromFormat(getCurrentIndex()?.format);
    const maps = buildCatalogMaps();
    const entries = getEntries() || [];
    const supported = entries.filter(e => resolveCalcSpecies(calc, genNum, e));
    const preferredAtk = getSelectedPokemon?.();
    const atkId = (preferredAtk && resolveCalcSpecies(calc, genNum, maps.pokemon.get(preferredAtk) || preferredAtk))
      ? preferredAtk
      : (supported[0]?.id || 'gholdengo');
    const defId = supported.find(e => e.id !== atkId)?.id || (atkId === 'corviknight' ? 'gholdengo' : 'corviknight');
    await Promise.all([
      loadSnapshotPreset('attacker', atkId),
      loadSnapshotPreset('defender', defId)
    ]);
  }

  function updateOutputs(shell, maps) {
    const stripEl = shell.querySelector('[data-dc-moves-strip]');
    const detailEl = shell.querySelector('[data-dc-result]');

    const results = attacker.moves.map(moveName => {
      if (!moveName) return null;
      return runDamageCalc({
        calc,
        genNum,
        attacker,
        defender,
        moveName,
        isCrit: field.isCrit,
        field
      });
    });

    if (!results[activeMoveIndex]) {
      const firstValid = results.findIndex(Boolean);
      if (firstValid >= 0) activeMoveIndex = firstValid;
    }

    stripEl.innerHTML = attacker.moves.map((moveName, idx) => {
      const res = results[idx];
      const active = idx === activeMoveIndex ? ' is-active' : '';
      if (!moveName || !res || res.error) {
        return `<button type="button" class="dc-move-card${active}" data-dc-move-idx="${idx}">
          <span class="dc-move-name">${escape(moveName ? zhShort(maps.moves, moveName) : `招式 ${idx + 1}（未选）`)}</span>
          <span class="dc-move-pct">—</span>
        </button>`;
      }
      const slug = String(res.moveType || 'normal').toLowerCase();
      return `<button type="button" class="dc-move-card${active}" data-dc-move-idx="${idx}">
        <div class="dc-move-top">
          <span class="type-badge type-${slug}">${escape(TYPES_ZH[res.moveType] || res.moveType)}</span>
          <span class="dc-move-name">${escape(zhShort(maps.moves, res.moveName))}</span>
        </div>
        <div class="dc-move-bottom">
          <strong class="dc-move-pct">${res.minPct.toFixed(1)}% – ${res.maxPct.toFixed(1)}%</strong>
          <small class="dc-move-ko">${escape(res.koZh)}</small>
        </div>
      </button>`;
    }).join('');

    stripEl.querySelectorAll('[data-dc-move-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeMoveIndex = Number(btn.dataset.dcMoveIdx);
        updateOutputs(shell, maps);
      });
    });

    const active = results[activeMoveIndex];
    if (!active) {
      detailEl.innerHTML = '<p class="empty">请为攻击方选择至少一个招式以计算伤害。</p>';
      return;
    }
    if (active.error) {
      detailEl.innerHTML = `<p class="empty empty-error">${escape(active.error)}</p>`;
      return;
    }

    // Update live computed stats inside both side tables
    for (const [sideKey, stats] of [['attacker', active.attackerStats], ['defender', active.defenderStats]]) {
      if (!stats) continue;
      for (const { key } of STATS_META) {
        const el = shell.querySelector(`[data-dc-stat="${sideKey}:${key}"]`);
        if (el && stats[key] !== undefined) el.textContent = stats[key];
      }
    }

    const hpBarClass = active.remainMinPct <= 20 ? 'is-low' : active.remainMinPct <= 50 ? 'is-mid' : 'is-high';
    const atkName = zhShort(maps.pokemon, attacker.species);
    const defName = zhShort(maps.pokemon, defender.species);
    const moveZh = zhShort(maps.moves, active.moveName);

    detailEl.innerHTML = `
      <div class="dc-result-hero">
        <div class="dc-result-main">
          <div class="dc-result-title">
            <span class="type-badge type-${String(active.moveType).toLowerCase()}">${escape(TYPES_ZH[active.moveType] || active.moveType)}</span>
            <strong>${escape(atkName)} → ${escape(moveZh)} → ${escape(defName)}</strong>
            <span class="meta-badge">${escape(CAT_ZH[active.moveCategory] || active.moveCategory)}${active.moveBp ? ` · 威力 ${active.moveBp}` : ''}</span>
          </div>
          <div class="dc-result-numbers">
            <strong class="dc-ko-headline">${escape(active.koZh)}</strong>
            <span class="dc-dmg-range">${active.min} – ${active.max} / ${active.maxHp} HP（${active.minPct.toFixed(1)}% – ${active.maxPct.toFixed(1)}%）</span>
          </div>
        </div>
        <button type="button" class="tb-btn" data-dc-copy-desc>复制公式</button>
      </div>

      <div class="dc-hp-visual" aria-label="防守方剩余血量范围">
        <div class="dc-hp-labels">
          <span>防守方剩余 HP 预估</span>
          <strong>${active.remainMinPct.toFixed(1)}% – ${active.remainMaxPct.toFixed(1)}%</strong>
        </div>
        <div class="dc-hp-track">
          <span class="dc-hp-max ${hpBarClass}" style="width:${active.remainMaxPct.toFixed(1)}%"></span>
          <span class="dc-hp-min ${hpBarClass}" style="width:${active.remainMinPct.toFixed(1)}%"></span>
        </div>
      </div>

      <p class="dc-desc-line"><code>${escape(active.fullDesc)}</code></p>
      <details class="dc-rolls-details">
        <summary>查看 ${active.rolls.length} 档乱数伤害明细</summary>
        <p class="dc-rolls-list">${active.rolls.join(', ')}</p>
      </details>
    `;

    const copyBtn = detailEl.querySelector('[data-dc-copy-desc]');
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(active.fullDesc);
        copyBtn.textContent = '已复制 ✓';
        setTimeout(() => { copyBtn.textContent = '复制公式'; }, 1500);
      } catch {
        copyBtn.textContent = '复制失败';
        setTimeout(() => { copyBtn.textContent = '复制公式'; }, 1500);
      }
    });
  }

  function wireSearchableField(wrap, { items, getLabel, onSelect }) {
    const input = wrap.querySelector('input');
    const dropdown = wrap.querySelector('.tb-picker-dropdown');

    const populate = query => {
      const trimmed = query.trim();
      const hits = (trimmed ? search(items, trimmed) : items).slice(0, 14);
      dropdown.replaceChildren();
      if (!hits.length) {
        dropdown.innerHTML = '<div class="tb-picker-empty">没有匹配项</div>';
        return;
      }
      for (const item of hits) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tb-picker-item';
        btn.innerHTML = `${item._avatar ? renderAvatarHtml(item, 'poke-avatar-xs') : ''}<span class="tb-picker-text"><strong>${escape(item.zh || item.en)}</strong><small>${escape(item.en)}${item._meta ? ` · ${escape(item._meta)}` : ''}</small></span>`;
        btn.addEventListener('click', () => {
          onSelect(item);
          input.value = getLabel(item);
          dropdown.hidden = true;
        });
        dropdown.appendChild(btn);
      }
      hydrateAvatars(dropdown);
    };

    input.addEventListener('focus', () => {
      input.select();
      populate('');
      dropdown.hidden = false;
    });
    input.addEventListener('input', () => {
      populate(input.value);
      dropdown.hidden = false;
    });
    wrap.addEventListener('focusout', event => {
      if (!wrap.contains(event.relatedTarget)) {
        setTimeout(() => { dropdown.hidden = true; }, 120);
      }
    });
  }

  function buildSideCard(sideKey, title, side, maps, gen, onChange, onRerender) {
    const sp = resolveCalcSpecies(calc, genNum, side.species || side.id);
    const monEntry = maps.pokemon.get(side.id) || { id: side.id, en: side.species };
    const typeBadges = (sp?.types || [])
      .map(t => `<span class="type-badge type-${String(t).toLowerCase()}">${escape(TYPES_ZH[t] || t)}</span>`)
      .join('');

    const card = document.createElement('section');
    card.className = `dc-side-card dc-side-${sideKey}`;
    card.setAttribute('aria-label', title);

    card.innerHTML = `
      <div class="dc-side-head">
        <h3>${title}</h3>
        <button type="button" class="tb-btn" data-dc-load-preset title="读取当前快照中该宝可梦的最热门配置">载入热门配置</button>
      </div>

      <div class="dc-mon-bar">
        ${renderAvatarHtml(monEntry, 'poke-avatar-sm')}
        <div class="calc-picker dc-mon-picker" data-picker="species">
          <input type="search" class="calc-picker-input" value="${escape(monEntry.zh ? `${monEntry.zh} (${monEntry.en})` : monEntry.en)}" placeholder="搜索宝可梦（中文 / English / 拼音）" autocomplete="off">
          <div class="tb-picker-dropdown" hidden></div>
        </div>
      </div>
      <div class="dc-mon-types">${typeBadges}</div>

      <div class="dc-props-grid">
        <label class="control-field">
          <span>等级</span>
          <input type="number" class="dc-input" data-prop="level" min="1" max="100" value="${side.level}">
        </label>
        <label class="control-field">
          <span>性格</span>
          <select class="dc-select" data-prop="nature">
            ${NATURES_INFO.map(n => `<option value="${n.en}"${n.en === side.nature ? ' selected' : ''}>${n.zh} (${n.note})</option>`).join('')}
          </select>
        </label>
        <div class="calc-picker control-field" data-picker="ability">
          <span>特性</span>
          <input type="search" class="calc-picker-input" value="${escape(zhLabel(maps.abilities, side.ability))}" placeholder="搜索特性" autocomplete="off">
          <div class="tb-picker-dropdown" hidden></div>
        </div>
        <div class="calc-picker control-field" data-picker="item">
          <span>道具</span>
          <input type="search" class="calc-picker-input" value="${escape(zhLabel(maps.items, side.item))}" placeholder="无道具（可搜索）" autocomplete="off">
          <div class="tb-picker-dropdown" hidden></div>
        </div>
        <label class="control-field">
          <span>太晶属性</span>
          <div class="dc-tera-row">
            <select class="dc-select" data-prop="teraType">
              ${Object.entries(TYPES_ZH).map(([en, zh]) => `<option value="${en}"${en === side.teraType ? ' selected' : ''}>${zh}</option>`).join('')}
            </select>
            <label class="calc-chip dc-tera-toggle"><input type="checkbox" data-prop="isTera"${side.isTera ? ' checked' : ''}><span>太晶化</span></label>
          </div>
        </label>
        <label class="control-field">
          <span>异常状态</span>
          <select class="dc-select" data-prop="status">
            ${STATUS_OPTIONS.map(s => `<option value="${s.value}"${s.value === side.status ? ' selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </label>
      </div>

      ${sideKey === 'attacker' ? `
      <div class="dc-moves-block">
        <span class="dc-sub-label">攻击方招式（4 槽同时计算）</span>
        <div class="dc-moves-inputs">
          ${side.moves.map((mv, idx) => `
            <div class="calc-picker" data-picker="move-${idx}">
              <input type="search" class="calc-picker-input" value="${escape(zhLabel(maps.moves, mv))}" placeholder="招式 ${idx + 1}（中文 / English / 拼音）" autocomplete="off">
              <div class="tb-picker-dropdown" hidden></div>
            </div>
          `).join('')}
        </div>
      </div>` : ''}

      <table class="dc-stats-table" aria-label="六项能力值">
        <thead>
          <tr><th>能力</th><th>种族</th><th>EV</th><th>IV</th><th>等级</th><th>实数</th></tr>
        </thead>
        <tbody>
          ${STATS_META.map(({ key, label }) => `
            <tr>
              <td><strong>${label}</strong></td>
              <td class="dc-num-cell">${sp?.baseStats?.[key] ?? '—'}</td>
              <td><input type="number" class="dc-mini-num" data-ev="${key}" min="0" max="252" step="4" value="${side.evs[key] ?? 0}"></td>
              <td><input type="number" class="dc-mini-num" data-iv="${key}" min="0" max="31" value="${side.ivs[key] ?? 31}"></td>
              <td>${key === 'hp' ? '—' : `<select class="dc-boost-sel" data-boost="${key}">${Array.from({ length: 13 }, (_, i) => 6 - i).map(v => `<option value="${v}"${v === (side.boosts[key] || 0) ? ' selected' : ''}>${v > 0 ? `+${v}` : v}</option>`).join('')}</select>`}</td>
              <td class="dc-stat-out" data-dc-stat="${sideKey}:${key}">—</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    hydrateAvatars(card);

    // Searchable species list
    const speciesItems = [...maps.pokemon.values()]
      .filter(entry => resolveCalcSpecies(calc, genNum, entry))
      .sort((a, b) => (b.usage ?? -1) - (a.usage ?? -1))
      .map(entry => ({ ...entry, _avatar: true }));

    wireSearchableField(card.querySelector('[data-picker="species"]'), {
      items: speciesItems,
      getLabel: item => (item.zh ? `${item.zh} (${item.en})` : item.en),
      onSelect: async item => {
        await loadSnapshotPreset(sideKey, item.id);
        onRerender();
      }
    });

    card.querySelector('[data-dc-load-preset]').addEventListener('click', async () => {
      await loadSnapshotPreset(sideKey, side.id);
      onRerender();
    });

    // Abilities list (species abilities prioritized first)
    const spAbilities = new Set(Object.values(sp?.abilities || {}).map(a => calc.toID(a)));
    const abilityItems = [...gen.abilities].map(ab => {
      const catEntry = maps.abilities.get(calc.toID(ab.name));
      return {
        id: calc.toID(ab.name),
        en: ab.name,
        zh: catEntry?.zh,
        pinyin: catEntry?.pinyin,
        initials: catEntry?.initials,
        _meta: spAbilities.has(calc.toID(ab.name)) ? '本物种特性' : ''
      };
    }).sort((a, b) => (b._meta ? 1 : 0) - (a._meta ? 1 : 0) || a.en.localeCompare(b.en));

    wireSearchableField(card.querySelector('[data-picker="ability"]'), {
      items: [{ id: '', en: '', zh: '无特性' }, ...abilityItems],
      getLabel: item => (item.en ? zhLabel(maps.abilities, item.en) : ''),
      onSelect: item => {
        side.ability = item.en;
        onChange();
      }
    });

    // Items list
    const itemItems = [...gen.items].map(it => {
      const catEntry = maps.items.get(calc.toID(it.name));
      return {
        id: calc.toID(it.name),
        en: it.name,
        zh: catEntry?.zh,
        pinyin: catEntry?.pinyin,
        initials: catEntry?.initials
      };
    }).sort((a, b) => a.en.localeCompare(b.en));

    wireSearchableField(card.querySelector('[data-picker="item"]'), {
      items: [{ id: '', en: '', zh: '无道具' }, ...itemItems],
      getLabel: item => (item.en ? zhLabel(maps.items, item.en) : ''),
      onSelect: item => {
        side.item = item.en;
        onChange();
      }
    });

    // Attacker 4 moves pickers
    if (sideKey === 'attacker') {
      const moveItems = [...gen.moves].map(mv => {
        const catEntry = maps.moves.get(calc.toID(mv.name));
        return {
          id: calc.toID(mv.name),
          en: mv.name,
          zh: catEntry?.zh,
          pinyin: catEntry?.pinyin,
          initials: catEntry?.initials,
          _meta: `${TYPES_ZH[mv.type] || mv.type}${mv.bp ? ` ${mv.bp}` : ''}`
        };
      }).sort((a, b) => (b.bp || 0) - (a.bp || 0) || a.en.localeCompare(b.en));

      for (let idx = 0; idx < 4; idx++) {
        wireSearchableField(card.querySelector(`[data-picker="move-${idx}"]`), {
          items: moveItems,
          getLabel: item => zhLabel(maps.moves, item.en),
          onSelect: item => {
            side.moves[idx] = item.en;
            activeMoveIndex = idx;
            onChange();
          }
        });
      }
    }

    // Standard inputs
    card.querySelectorAll('[data-prop]').forEach(el => {
      const prop = el.dataset.prop;
      const evt = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, () => {
        side[prop] = el.type === 'checkbox' ? el.checked : (prop === 'level' ? Math.max(1, Math.min(100, Number(el.value) || 100)) : el.value);
        onChange();
      });
    });

    card.querySelectorAll('[data-ev]').forEach(el => {
      el.addEventListener('input', () => {
        side.evs[el.dataset.ev] = Math.max(0, Math.min(252, Number(el.value) || 0));
        onChange();
      });
    });

    card.querySelectorAll('[data-iv]').forEach(el => {
      el.addEventListener('input', () => {
        side.ivs[el.dataset.iv] = Math.max(0, Math.min(31, Number(el.value) || 0));
        onChange();
      });
    });

    card.querySelectorAll('[data-boost]').forEach(el => {
      el.addEventListener('change', () => {
        side.boosts[el.dataset.boost] = Number(el.value) || 0;
        onChange();
      });
    });

    return card;
  }

  async function render() {
    container.innerHTML = '<div class="empty">正在加载伤害计算引擎…</div>';
    try {
      calc = await loadSmogonCalc();
    } catch (error) {
      container.innerHTML = `<div class="empty empty-error">${escape(error.message)}</div>`;
      return;
    }

    await initDefaultsIfNeeded();
    const maps = buildCatalogMaps();
    const gen = calc.Generations.get(genNum);

    container.replaceChildren();
    const shell = document.createElement('div');
    shell.className = 'dc-shell';

    shell.innerHTML = `
      <section class="dc-output-panel" aria-label="伤害计算结果">
        <div class="dc-moves-strip" data-dc-moves-strip></div>
        <div class="dc-result-box" data-dc-result></div>
      </section>
      <div class="dc-grid" data-dc-grid></div>
    `;

    const grid = shell.querySelector('[data-dc-grid]');
    const onChange = () => updateOutputs(shell, maps);
    const onRerender = () => { void render(); };

    const atkCard = buildSideCard('attacker', '攻击方', attacker, maps, gen, onChange, onRerender);
    const defCard = buildSideCard('defender', '防守方', defender, maps, gen, onChange, onRerender);

    const fieldCard = document.createElement('section');
    fieldCard.className = 'dc-field-card';
    fieldCard.setAttribute('aria-label', '对战场地与条件');
    fieldCard.innerHTML = `
      <div class="dc-side-head">
        <h3>场地与条件</h3>
        <button type="button" class="tb-btn tb-btn-primary" data-dc-swap>⇄ 攻防互换</button>
      </div>

      <div class="dc-field-stack">
        <label class="control-field">
          <span>计算世代</span>
          <select class="dc-select" data-field="gen">
            ${Array.from({ length: 9 }, (_, i) => 9 - i).map(g => `<option value="${g}"${g === genNum ? ' selected' : ''}>第 ${g} 世代</option>`).join('')}
          </select>
        </label>

        <div class="dc-field-group">
          <span class="dc-sub-label">对战模式</span>
          <div class="st-inline">
            <button type="button" class="st-pill${field.gameType === 'Singles' ? ' is-active' : ''}" data-dc-gametype="Singles">单打 (6v6)</button>
            <button type="button" class="st-pill${field.gameType === 'Doubles' ? ' is-active' : ''}" data-dc-gametype="Doubles">双打</button>
          </div>
        </div>

        <label class="control-field">
          <span>天气</span>
          <select class="dc-select" data-field="weather">
            ${WEATHERS.map(w => `<option value="${w.value}"${w.value === field.weather ? ' selected' : ''}>${w.label}</option>`).join('')}
          </select>
        </label>

        <label class="control-field">
          <span>场地</span>
          <select class="dc-select" data-field="terrain">
            ${TERRAINS.map(t => `<option value="${t.value}"${t.value === field.terrain ? ' selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </label>

        <div class="dc-field-group">
          <span class="dc-sub-label">进攻与防御修正</span>
          <div class="st-toggles">
            <label class="calc-chip"><input type="checkbox" data-field-bool="isCrit"${field.isCrit ? ' checked' : ''}><span>命中要害</span></label>
            <label class="calc-chip"><input type="checkbox" data-field-bool="helpingHand"${field.helpingHand ? ' checked' : ''}><span>帮助 ×1.5</span></label>
            <label class="calc-chip"><input type="checkbox" data-field-bool="reflect"${field.reflect ? ' checked' : ''}><span>防守方反射壁</span></label>
            <label class="calc-chip"><input type="checkbox" data-field-bool="lightScreen"${field.lightScreen ? ' checked' : ''}><span>防守方光墙</span></label>
            <label class="calc-chip"><input type="checkbox" data-field-bool="auroraVeil"${field.auroraVeil ? ' checked' : ''}><span>防守方极光幕</span></label>
            <label class="calc-chip"><input type="checkbox" data-field-bool="stealthRock"${field.stealthRock ? ' checked' : ''}><span>防守方隐形岩</span></label>
          </div>
        </div>

        <label class="control-field">
          <span>防守方撒菱层数</span>
          <select class="dc-select" data-field="spikes">
            ${[0, 1, 2, 3].map(n => `<option value="${n}"${n === field.spikes ? ' selected' : ''}>${n === 0 ? '无撒菱' : `${n} 层撒菱`}</option>`).join('')}
          </select>
        </label>
      </div>
    `;

    fieldCard.querySelector('[data-dc-swap]').addEventListener('click', () => {
      const prevAtk = attacker;
      attacker = defender;
      defender = prevAtk;
      activeMoveIndex = 0;
      void render();
    });

    fieldCard.querySelector('[data-field="gen"]').addEventListener('change', e => {
      genNum = Number(e.target.value);
      void render();
    });

    fieldCard.querySelectorAll('[data-dc-gametype]').forEach(btn => {
      btn.addEventListener('click', () => {
        field.gameType = btn.dataset.dcGametype;
        fieldCard.querySelectorAll('[data-dc-gametype]').forEach(b => b.classList.toggle('is-active', b.dataset.dcGametype === field.gameType));
        onChange();
      });
    });

    fieldCard.querySelector('[data-field="weather"]').addEventListener('change', e => {
      field.weather = e.target.value;
      onChange();
    });

    fieldCard.querySelector('[data-field="terrain"]').addEventListener('change', e => {
      field.terrain = e.target.value;
      onChange();
    });

    fieldCard.querySelector('[data-field="spikes"]').addEventListener('change', e => {
      field.spikes = Number(e.target.value) || 0;
      onChange();
    });

    fieldCard.querySelectorAll('[data-field-bool]').forEach(cb => {
      cb.addEventListener('change', () => {
        field[cb.dataset.fieldBool] = cb.checked;
        onChange();
      });
    });

    grid.appendChild(atkCard);
    grid.appendChild(fieldCard);
    grid.appendChild(defCard);

    container.appendChild(shell);
    updateOutputs(shell, maps);
  }

  return {
    render,
    onSnapshotChange() {
      genNum = genFromFormat(getCurrentIndex()?.format);
      if (initialized) void render();
    }
  };
}
