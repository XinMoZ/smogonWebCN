import { search } from './search.mjs';
import { formatShowdownTeam, parseShowdownTeam } from './showdown-paste.mjs';
import {
  MAX_TEAM_SIZE,
  avatarMonogram,
  avatarPalette,
  buildTeamGraph,
  computeEdgePaths,
  spriteUrls
} from './team-graph.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const percent = value => `${(value * 100).toFixed(1)}%`;

function attachSpriteFallback(img, urls) {
  let index = 0;
  img.addEventListener('error', () => {
    index += 1;
    if (index < urls.length) {
      img.src = urls[index];
    } else {
      img.hidden = true;
    }
  });
  img.addEventListener('load', () => {
    img.dataset.loaded = 'true';
  });
}

function createAvatarMedia(entry) {
  const [c1, c2] = avatarPalette(entry.id);
  const monogram = avatarMonogram(entry);
  const urls = spriteUrls(entry);
  const wrap = document.createElement('span');
  wrap.className = 'tb-avatar-media';
  wrap.style.background = `linear-gradient(135deg, ${c1}, ${c2})`;

  const fallback = document.createElement('span');
  fallback.className = 'tb-avatar-fallback';
  fallback.textContent = monogram;
  wrap.appendChild(fallback);

  if (urls.length) {
    const img = document.createElement('img');
    img.className = 'tb-avatar-img';
    img.alt = entry.zh || entry.en || entry.id;
    img.draggable = false;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = urls[0];
    attachSpriteFallback(img, urls);
    wrap.appendChild(img);
  }
  return wrap;
}

export function createTeamBuilder({
  container,
  getEntries,
  getCatalog,
  getCurrentIndex,
  fetchDetail,
  onTeamChange,
  onInspectPokemon
}) {
  let teamIds = [];
  let detailsById = new Map();
  let customPositions = new Map();
  let snapshotKey = '';
  let renderVersion = 0;
  let currentGraph = null;
  let hoveredId = null;
  let mobileTab = 'teammate';
  let mobileFocusId = null;

  function buildLookup() {
    const map = new Map();
    for (const entry of (getCatalog()?.pokemon || [])) {
      map.set(entry.id, { ...entry });
    }
    for (const entry of (getEntries() || [])) {
      map.set(entry.id, { ...(map.get(entry.id) || {}), ...entry });
    }
    return map;
  }

  function currentSnapKey() {
    const idx = getCurrentIndex();
    return idx ? `${idx.month}/${idx.format}/${idx.rating}` : '';
  }

  async function ensureDetails(ids) {
    const idx = getCurrentIndex();
    if (!idx) return;
    const key = currentSnapKey();
    if (key !== snapshotKey) {
      snapshotKey = key;
      detailsById = new Map();
    }
    const entriesMap = new Map((getEntries() || []).map(row => [row.id, row]));
    const missing = ids.filter(id => !detailsById.has(id) && entriesMap.has(id));
    if (!missing.length) return;
    await Promise.all(missing.map(async id => {
      try {
        const detail = await fetchDetail(id, idx);
        if (snapshotKey === key) detailsById.set(id, detail);
      } catch {
        if (snapshotKey === key) detailsById.set(id, { teammates: [], counters: [] });
      }
    }));
  }

  function addMember(id) {
    if (!id || teamIds.includes(id) || teamIds.length >= MAX_TEAM_SIZE) return false;
    teamIds = [...teamIds, id];
    customPositions.delete(id);
    onTeamChange?.(teamIds);
    void render();
    return true;
  }

  function removeMember(id) {
    if (!teamIds.includes(id)) return false;
    teamIds = teamIds.filter(item => item !== id);
    customPositions.delete(id);
    if (hoveredId === id) hoveredId = null;
    if (mobileFocusId === id) mobileFocusId = null;
    onTeamChange?.(teamIds);
    void render();
    return true;
  }

  function setTeam(ids) {
    const next = [...new Set((ids || []).filter(Boolean))].slice(0, MAX_TEAM_SIZE);
    teamIds = next;
    customPositions.clear();
    void render();
  }

  function getTeam() {
    return [...teamIds];
  }

  function describeNode(node, lookup) {
    const name = `${node.zh || node.en}${node.zh ? ` (${node.en})` : ''}`;
    if (node.role === 'team') {
      const usageTxt = node.usage !== undefined ? `使用率 ${percent(node.usage)}` : '当前快照无统计';
      return `<strong>${escape(name)}</strong> · 已选队员 #${node.slot} · ${usageTxt} · 点击头像移出队伍`;
    }
    if (node.role === 'teammate') {
      const mates = node.connectedTeamIds
        .map(tid => lookup.get(tid)?.zh || lookup.get(tid)?.en || tid)
        .join('、');
      const dualNote = node.isDualThreat ? ' · 同时是部分队员的劣势对手' : '';
      return `<strong>${escape(name)}</strong> · 推荐队友（联动：${escape(mates)}，最高搭配 ${percent(node.maxShare)}）${dualNote} · ${teamIds.length >= MAX_TEAM_SIZE ? '队伍已满 6 只' : '点击头像加入队伍'}`;
    }
    const targets = node.connectedTeamIds
      .map(tid => lookup.get(tid)?.zh || lookup.get(tid)?.en || tid)
      .join('、');
    return `<strong>${escape(name)}</strong> · 劣势对手（针对：${escape(targets)}，最高遭遇比例 ${percent(node.maxProbability)}） · ${teamIds.length >= MAX_TEAM_SIZE ? '队伍已满 6 只' : '点击头像加入队伍'}`;
  }

  function renderInspector(inspectorEl, node, lookup) {
    if (!inspectorEl) return;
    if (!node) {
      inspectorEl.innerHTML = '悬停任意头像高亮关联连线；点击头像加入或移出队伍；按住头像拖拽可自由调整布局。';
      return;
    }
    inspectorEl.innerHTML = describeNode(node, lookup);
  }

  function openShowdownModal(lookup) {
    const existing = document.getElementById('tb-showdown-modal');
    if (existing) existing.remove();

    const idx = getCurrentIndex();
    const isLegacy = Boolean(idx?.format && /^gen[12]/.test(idx.format));
    const initialText = formatShowdownTeam(teamIds, detailsById, lookup, { legacy: isLegacy });

    const backdrop = document.createElement('div');
    backdrop.id = 'tb-showdown-modal';
    backdrop.className = 'tb-modal-backdrop';
    backdrop.innerHTML = `
      <div class="tb-modal" role="dialog" aria-modal="true" aria-labelledby="tb-modal-title">
        <div class="tb-modal-head">
          <h3 id="tb-modal-title">Pokémon Showdown 队伍文本</h3>
          <button type="button" class="tb-modal-close" aria-label="关闭">×</button>
        </div>
        <textarea class="tb-modal-textarea" spellcheck="false" placeholder="在此粘贴 Pokémon Showdown 格式队伍文本，或直接复制下方生成的配置…"></textarea>
        <p class="tb-modal-feedback" role="status" aria-live="polite"></p>
        <div class="tb-modal-actions">
          <button type="button" class="tb-btn tb-btn-primary" data-modal-import>从文本导入队伍</button>
          <button type="button" class="tb-btn" data-modal-copy>一键复制</button>
          <button type="button" class="tb-btn" data-modal-clear>清空文本</button>
          <button type="button" class="tb-btn" data-modal-close>关闭</button>
        </div>
      </div>
    `;

    const textarea = backdrop.querySelector('.tb-modal-textarea');
    const feedback = backdrop.querySelector('.tb-modal-feedback');
    textarea.value = initialText;

    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);

    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) close();
    });
    backdrop.querySelector('.tb-modal-close').addEventListener('click', close);
    backdrop.querySelector('[data-modal-close]').addEventListener('click', close);

    backdrop.querySelector('[data-modal-clear]').addEventListener('click', () => {
      textarea.value = '';
      feedback.textContent = '';
      textarea.focus();
    });

    backdrop.querySelector('[data-modal-copy]').addEventListener('click', async () => {
      const value = textarea.value.trim();
      if (!value) {
        feedback.textContent = '文本框为空，暂无可复制内容。';
        return;
      }
      try {
        await navigator.clipboard.writeText(value);
        feedback.textContent = '已复制到剪贴板 ✓';
      } catch {
        textarea.select();
        feedback.textContent = '已选中文本，请按 Ctrl+C 复制。';
      }
    });

    backdrop.querySelector('[data-modal-import]').addEventListener('click', () => {
      const { teamIds: parsed, unmatched } = parseShowdownTeam(
        textarea.value,
        getCatalog()?.pokemon || [],
        MAX_TEAM_SIZE
      );
      if (!parsed.length) {
        feedback.textContent = unmatched.length
          ? `未识别到有效宝可梦：${unmatched.slice(0, 3).join('、')}`
          : '请先粘贴有效的 Pokémon Showdown 队伍文本。';
        return;
      }
      teamIds = parsed;
      customPositions.clear();
      hoveredId = null;
      onTeamChange?.(teamIds);
      void render();
      if (unmatched.length) {
        feedback.textContent = `已导入 ${parsed.length} 只宝可梦（未识别：${unmatched.slice(0, 3).join('、')}）`;
      } else {
        close();
      }
    });

    document.body.appendChild(backdrop);
    textarea.focus();
    if (initialText) textarea.select();
  }

  function buildEdgeElements(svg, graph) {
    svg.replaceChildren();
    const edgePaths = new Map();
    const computed = computeEdgePaths(graph);

    const ordered = [
      ...graph.edges.filter(edge => edge.kind === 'counter'),
      ...graph.edges.filter(edge => edge.kind === 'teammate')
    ];

    for (const edge of ordered) {
      const d = computed.get(edge.id);
      if (!d) continue;
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', `tb-edge tb-edge-${edge.kind}`);
      path.dataset.source = edge.source;
      path.dataset.target = edge.target;
      path.dataset.kind = edge.kind;
      const strokeWidth = 1.6 + Math.min(1.8, (edge.weight || 0) * 2.8);
      path.style.strokeWidth = `${strokeWidth.toFixed(2)}px`;
      svg.appendChild(path);
      edgePaths.set(edge.id, { path, edge });
    }
    return edgePaths;
  }

  function refreshAllEdges(graph, edgePaths) {
    const computed = computeEdgePaths(graph);
    for (const [id, { path }] of edgePaths.entries()) {
      const d = computed.get(id);
      if (d) path.setAttribute('d', d);
    }
  }

  function applyFocusHighlight(stageEl, svg, nodeEls, activeId, graph) {
    if (!activeId) {
      stageEl.classList.remove('is-focusing');
      svg.querySelectorAll('.tb-edge').forEach(el => el.classList.remove('is-highlighted', 'is-dimmed'));
      nodeEls.forEach(el => el.classList.remove('is-highlighted', 'is-dimmed'));
      return;
    }

    const neighborIds = new Set([activeId]);
    for (const edge of graph.edges) {
      if (edge.source === activeId) neighborIds.add(edge.target);
      else if (edge.target === activeId) neighborIds.add(edge.source);
    }

    stageEl.classList.add('is-focusing');
    svg.querySelectorAll('.tb-edge').forEach(el => {
      const connected = el.dataset.source === activeId || el.dataset.target === activeId;
      el.classList.toggle('is-highlighted', connected);
      el.classList.toggle('is-dimmed', !connected);
    });
    nodeEls.forEach((el, id) => {
      const related = neighborIds.has(id);
      el.classList.toggle('is-highlighted', related);
      el.classList.toggle('is-dimmed', !related);
    });
  }

  function renderPickerDropdown(dropdownEl, query, lookup) {
    const entries = getEntries() || [];
    const trimmed = query.trim();
    const source = trimmed
      ? [...lookup.values()].sort((a, b) => (b.usage ?? -1) - (a.usage ?? -1))
      : entries.slice(0, 14);
    const matches = (trimmed ? search(source, trimmed) : source).slice(0, 12);

    dropdownEl.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'tb-picker-empty';
      empty.textContent = '没有匹配的宝可梦';
      dropdownEl.appendChild(empty);
      return;
    }

    for (const entry of matches) {
      const inTeam = teamIds.includes(entry.id);
      const isFull = !inTeam && teamIds.length >= MAX_TEAM_SIZE;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'tb-picker-item';
      item.disabled = isFull;

      const mini = createAvatarMedia(entry);
      mini.classList.add('tb-mini-avatar');
      item.appendChild(mini);

      const text = document.createElement('span');
      text.className = 'tb-picker-text';
      text.innerHTML = `<strong>${escape(entry.zh || entry.en)}</strong><small>${escape(entry.en)}${entry.usage !== undefined ? ` · ${percent(entry.usage)}` : ''}</small>`;
      item.appendChild(text);

      const badge = document.createElement('span');
      badge.className = `tb-picker-action${inTeam ? ' is-in' : ''}`;
      badge.textContent = inTeam ? '移出' : (isFull ? '已满' : '＋ 加入');
      item.appendChild(badge);

      item.addEventListener('click', () => {
        if (inTeam) removeMember(entry.id);
        else addMember(entry.id);
        dropdownEl.hidden = true;
      });
      dropdownEl.appendChild(item);
    }
  }

  async function render() {
    const version = ++renderVersion;
    const lookup = buildLookup();
    const entries = getEntries() || [];

    // Ensure detail JSONs are loaded for every team member
    if (teamIds.length) {
      await ensureDetails(teamIds);
      if (version !== renderVersion) return;
    }

    const graph = buildTeamGraph({
      teamIds,
      detailsById,
      pokemonLookup: lookup,
      width: 1140,
      height: 640
    });

    // Preserve user's manually dragged positions where still present
    for (const node of graph.nodes) {
      const saved = customPositions.get(node.id);
      if (saved) {
        node.x = Math.max(46, Math.min(graph.width - 46, saved.x));
        node.y = Math.max(54, Math.min(graph.height - 54, saved.y));
      }
    }
    currentGraph = graph;

    container.replaceChildren();

    const shell = document.createElement('div');
    shell.className = 'tb-shell';

    // 1. Header bar: quick search picker + roster chips + action buttons
    const topBar = document.createElement('div');
    topBar.className = 'tb-header';

    const pickerWrap = document.createElement('div');
    pickerWrap.className = 'tb-picker';
    pickerWrap.innerHTML = `
      <svg class="tb-picker-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>
      </svg>
      <input type="search" class="tb-picker-input" placeholder="添加宝可梦到配队图（中文 / English / 拼音）" autocomplete="off" aria-label="添加宝可梦到配队图">
      <div class="tb-picker-dropdown" hidden></div>
    `;

    const pickerInput = pickerWrap.querySelector('.tb-picker-input');
    const pickerDropdown = pickerWrap.querySelector('.tb-picker-dropdown');
    pickerInput.addEventListener('focus', () => {
      renderPickerDropdown(pickerDropdown, pickerInput.value, lookup);
      pickerDropdown.hidden = false;
    });
    pickerInput.addEventListener('input', () => {
      renderPickerDropdown(pickerDropdown, pickerInput.value, lookup);
      pickerDropdown.hidden = false;
    });
    pickerWrap.addEventListener('focusout', event => {
      if (!pickerWrap.contains(event.relatedTarget)) {
        setTimeout(() => { pickerDropdown.hidden = true; }, 120);
      }
    });

    const actions = document.createElement('div');
    actions.className = 'tb-actions';
    actions.innerHTML = `
      <span class="tb-team-counter">已选 <strong>${teamIds.length}</strong> / ${MAX_TEAM_SIZE}</span>
      <button type="button" class="tb-btn" data-tb-reset ${customPositions.size ? '' : 'disabled'}>重置排版</button>
      <button type="button" class="tb-btn" data-tb-copy>复制 / 导入队伍</button>
      <button type="button" class="tb-btn tb-btn-danger" data-tb-clear ${teamIds.length ? '' : 'disabled'}>清空</button>
    `;

    actions.querySelector('[data-tb-reset]').addEventListener('click', () => {
      customPositions.clear();
      void render();
    });
    actions.querySelector('[data-tb-clear]').addEventListener('click', () => {
      teamIds = [];
      customPositions.clear();
      hoveredId = null;
      mobileFocusId = null;
      onTeamChange?.(teamIds);
      void render();
    });
    actions.querySelector('[data-tb-copy]').addEventListener('click', () => {
      openShowdownModal(lookup);
    });

    topBar.appendChild(pickerWrap);
    topBar.appendChild(actions);
    shell.appendChild(topBar);

    // 2. Compact 6-slot roster dock
    const roster = document.createElement('div');
    roster.className = 'tb-roster';
    roster.setAttribute('aria-label', '当前队伍槽位');
    for (let slot = 0; slot < MAX_TEAM_SIZE; slot++) {
      const id = teamIds[slot];
      if (id) {
        const p = lookup.get(id) || { id, en: id };
        const chip = document.createElement('div');
        chip.className = 'tb-slot tb-slot-filled';

        const infoBtn = document.createElement('button');
        infoBtn.type = 'button';
        infoBtn.className = 'tb-slot-main';
        infoBtn.title = `查看 ${p.zh || p.en} 详细统计`;
        const mini = createAvatarMedia(p);
        mini.classList.add('tb-slot-avatar');
        infoBtn.appendChild(mini);
        const label = document.createElement('span');
        label.className = 'tb-slot-name';
        label.textContent = p.zh || p.en;
        infoBtn.appendChild(label);
        infoBtn.addEventListener('click', () => onInspectPokemon?.(id));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'tb-slot-remove';
        delBtn.setAttribute('aria-label', `将 ${p.zh || p.en} 移出队伍`);
        delBtn.title = '移出队伍';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', () => removeMember(id));

        chip.appendChild(infoBtn);
        chip.appendChild(delBtn);
        roster.appendChild(chip);
      } else {
        const emptySlot = document.createElement('div');
        emptySlot.className = 'tb-slot tb-slot-empty';
        emptySlot.innerHTML = `<span class="tb-slot-num">${slot + 1}</span><span>空位</span>`;
        roster.appendChild(emptySlot);
      }
    }
    shell.appendChild(roster);

    // 3. Three-zone interactive graph stage
    const stageWrap = document.createElement('div');
    stageWrap.className = 'tb-stage-scroll';

    const stage = document.createElement('div');
    stage.className = 'tb-stage';
    stage.style.aspectRatio = `${graph.width} / ${graph.height}`;

    // Background zone guides (Left: Teammates, Center: Team, Right: 劣势对手)
    stage.innerHTML = `
      <div class="tb-zone tb-zone-left" aria-hidden="true">
        <div class="tb-zone-head">
          <span class="tb-zone-title">推荐队友</span>
        </div>
      </div>
      <div class="tb-zone tb-zone-center" aria-hidden="true">
        <div class="tb-zone-head">
          <span class="tb-zone-title">已选队伍</span>
          <span class="tb-zone-sub">${teamIds.length} / ${MAX_TEAM_SIZE}</span>
        </div>
      </div>
      <div class="tb-zone tb-zone-right" aria-hidden="true">
        <div class="tb-zone-head">
          <span class="tb-zone-title">劣势对手</span>
        </div>
      </div>
    `;

    // SVG layer for solid / dashed / dash-dot curves
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'tb-svg');
    svg.setAttribute('viewBox', `0 0 ${graph.width} ${graph.height}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    stage.appendChild(svg);

    const nodesLayer = document.createElement('div');
    nodesLayer.className = 'tb-nodes-layer';
    stage.appendChild(nodesLayer);

    // Bottom inspector bar element (no legend)
    const footerBar = document.createElement('div');
    footerBar.className = 'tb-footer';
    footerBar.innerHTML = `<div class="tb-inspector" aria-live="polite"></div>`;
    const inspectorEl = footerBar.querySelector('.tb-inspector');
    renderInspector(inspectorEl, null, lookup);

    if (!teamIds.length) {
      // Starter state: pick from top environment Pokémon
      const starter = document.createElement('div');
      starter.className = 'tb-starter';
      starter.innerHTML = `
        <h3>选择一只核心宝可梦开始互动配队</h3>
        <div class="tb-starter-grid"></div>
      `;
      const grid = starter.querySelector('.tb-starter-grid');
      for (const entry of entries.slice(0, 8)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tb-starter-chip';
        const avatar = document.createElement('span');
        avatar.className = 'tb-avatar tb-avatar-sm';
        avatar.appendChild(createAvatarMedia(entry));
        const overlay = document.createElement('span');
        overlay.className = 'tb-overlay tb-overlay-add';
        overlay.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
        avatar.appendChild(overlay);
        btn.appendChild(avatar);

        const lbl = document.createElement('span');
        lbl.className = 'tb-starter-label';
        lbl.innerHTML = `<strong>${escape(entry.zh || entry.en)}</strong><small>#${entry.rank} · ${percent(entry.usage)}</small>`;
        btn.appendChild(lbl);

        btn.addEventListener('click', () => addMember(entry.id));
        grid.appendChild(btn);
      }
      stage.appendChild(starter);
    } else {
      const edgePaths = buildEdgeElements(svg, graph);
      const nodeEls = new Map();

      for (const node of graph.nodes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tb-node tb-node-${node.role}${node.degree >= 2 ? ' is-shared' : ''}${node.isDualThreat ? ' is-dual' : ''}`;
        btn.dataset.id = node.id;
        btn.dataset.role = node.role;
        btn.style.left = `${(node.x / graph.width) * 100}%`;
        btn.style.top = `${(node.y / graph.height) * 100}%`;

        const isTeam = node.role === 'team';
        const isFull = !isTeam && teamIds.length >= MAX_TEAM_SIZE;
        btn.setAttribute(
          'aria-label',
          isTeam
            ? `${node.zh || node.en}（已选队员，点击移出队伍）`
            : `${node.zh || node.en}（${node.role === 'teammate' ? '推荐队友' : '劣势对手'}，${isFull ? '队伍已满' : '点击加入队伍'}）`
        );

        const avatar = document.createElement('span');
        avatar.className = 'tb-avatar';
        avatar.appendChild(createAvatarMedia(node));

        const overlay = document.createElement('span');
        overlay.className = `tb-overlay ${isTeam ? 'tb-overlay-remove' : (isFull ? 'tb-overlay-full' : 'tb-overlay-add')}`;
        overlay.innerHTML = isTeam
          ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg><span>移出</span>'
          : (isFull
            ? '<span>已满</span>'
            : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>加入</span>');
        avatar.appendChild(overlay);
        // Corner pill badge anchored directly to the circular avatar rim
        if (isTeam) {
          const pill = document.createElement('span');
          pill.className = 'tb-node-badge tb-badge-team';
          pill.textContent = `#${node.slot}`;
          avatar.appendChild(pill);
        } else if (node.degree >= 2) {
          const pill = document.createElement('span');
          pill.className = `tb-node-badge ${node.role === 'teammate' ? 'tb-badge-synergy' : 'tb-badge-threat'}`;
          pill.textContent = `×${node.degree}`;
          pill.title = node.role === 'teammate' ? `与 ${node.degree} 位队员共同推荐` : `与 ${node.degree} 位队员构成劣势对位`;
          avatar.appendChild(pill);
        }
        btn.appendChild(avatar);

        const caption = document.createElement('span');
        caption.className = 'tb-node-caption';
        const subText = isTeam
          ? (node.usage !== undefined ? percent(node.usage) : '')
          : node.role === 'teammate'
            ? percent(node.maxShare)
            : percent(node.maxProbability);
        caption.innerHTML = `<strong>${escape(node.zh || node.en)}</strong>${subText ? `<small>${subText}</small>` : ''}`;
        btn.appendChild(caption);

        // Hover / focus highlight
        const onEnter = () => {
          hoveredId = node.id;
          applyFocusHighlight(stage, svg, nodeEls, node.id, graph);
          renderInspector(inspectorEl, node, lookup);
        };
        const onLeave = () => {
          if (hoveredId === node.id) {
            hoveredId = null;
            applyFocusHighlight(stage, svg, nodeEls, null, graph);
            renderInspector(inspectorEl, null, lookup);
          }
        };
        btn.addEventListener('mouseenter', onEnter);
        btn.addEventListener('mouseleave', onLeave);
        btn.addEventListener('focus', onEnter);
        btn.addEventListener('blur', onLeave);

        // Prevent native browser image drag from hijacking pointer drag on the avatar
        btn.addEventListener('dragstart', event => event.preventDefault());

        // Pointer drag + click distinction
        let pointerState = null;
        let suppressNextClick = false;

        btn.addEventListener('pointerdown', event => {
          if (event.button !== 0) return;
          const rect = stage.getBoundingClientRect();
          pointerState = {
            pointerId: event.pointerId,
            startClientX: event.clientX,
            startClientY: event.clientY,
            origX: node.x,
            origY: node.y,
            rect,
            dragged: false
          };
          btn.setPointerCapture(event.pointerId);
        });

        btn.addEventListener('pointermove', event => {
          if (!pointerState || pointerState.pointerId !== event.pointerId) return;
          const dxPx = event.clientX - pointerState.startClientX;
          const dyPx = event.clientY - pointerState.startClientY;
          if (!pointerState.dragged && Math.hypot(dxPx, dyPx) < 6) return;
          if (!pointerState.dragged) {
            pointerState.dragged = true;
            btn.classList.add('is-dragging');
          }
          const scaleX = graph.width / Math.max(pointerState.rect.width, 1);
          const scaleY = graph.height / Math.max(pointerState.rect.height, 1);
          node.x = Math.max(46, Math.min(graph.width - 46, pointerState.origX + dxPx * scaleX));
          node.y = Math.max(54, Math.min(graph.height - 54, pointerState.origY + dyPx * scaleY));
          btn.style.left = `${(node.x / graph.width) * 100}%`;
          btn.style.top = `${(node.y / graph.height) * 100}%`;
          refreshAllEdges(graph, edgePaths);
        });

        const finishDrag = event => {
          if (!pointerState || pointerState.pointerId !== event.pointerId) return;
          if (pointerState.dragged) {
            customPositions.set(node.id, { x: node.x, y: node.y });
            btn.classList.remove('is-dragging');
            suppressNextClick = true;
            const resetBtn = actions.querySelector('[data-tb-reset]');
            if (resetBtn) resetBtn.disabled = false;
          }
          pointerState = null;
        };
        btn.addEventListener('pointerup', finishDrag);
        btn.addEventListener('pointercancel', finishDrag);

        btn.addEventListener('click', () => {
          if (suppressNextClick) {
            suppressNextClick = false;
            return;
          }
          if (isTeam) removeMember(node.id);
          else if (!isFull) addMember(node.id);
        });

        nodesLayer.appendChild(btn);
        nodeEls.set(node.id, btn);
      }

      // Empty hint if snapshot lacks teammate/counter data for chosen member(s)
      if (!graph.teammateNodes.length && !graph.counterNodes.length) {
        const hint = document.createElement('div');
        hint.className = 'tb-nodata-banner';
        hint.textContent = '当前所选宝可梦在此快照中暂无队友或劣势对手统计，请尝试切换其他分级或添加其他宝可梦。';
        stage.appendChild(hint);
      }
    }

    stageWrap.appendChild(stage);
    shell.appendChild(stageWrap);
    shell.appendChild(footerBar);

    // 4. Mobile-native touch board (shown on <= 820px via CSS; shares exact same graph & state)
    const mobileBoard = document.createElement('div');
    mobileBoard.className = 'tb-mobile-board';

    if (!teamIds.length) {
      const mStarter = document.createElement('div');
      mStarter.className = 'tb-m-starter';
      mStarter.innerHTML = '<h3>选择一只核心宝可梦开始互动配队</h3><div class="tb-m-starter-grid"></div>';
      const mGrid = mStarter.querySelector('.tb-m-starter-grid');
      for (const entry of entries.slice(0, 8)) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'tb-m-card tb-m-card-starter';
        const av = document.createElement('span');
        av.className = 'tb-avatar tb-avatar-sm';
        av.appendChild(createAvatarMedia(entry));
        chip.appendChild(av);
        const info = document.createElement('span');
        info.className = 'tb-m-card-info';
        info.innerHTML = `<strong>${escape(entry.zh || entry.en)}</strong><small>#${entry.rank} · ${percent(entry.usage)}</small>`;
        chip.appendChild(info);
        const plus = document.createElement('span');
        plus.className = 'tb-m-action-icon tb-m-add';
        plus.textContent = '＋';
        chip.appendChild(plus);
        chip.addEventListener('click', () => addMember(entry.id));
        mGrid.appendChild(chip);
      }
      mobileBoard.appendChild(mStarter);
    } else {
      if (mobileFocusId && !teamIds.includes(mobileFocusId)) mobileFocusId = null;

      // Mobile center team ring strip (tap avatar to focus its links, tap × to remove)
      const teamStrip = document.createElement('div');
      teamStrip.className = 'tb-m-team-strip';
      teamStrip.innerHTML = `<div class="tb-m-strip-head"><span>已选队伍（${teamIds.length} / ${MAX_TEAM_SIZE}）</span>${mobileFocusId ? `<button type="button" class="tb-m-clear-focus">显示全队</button>` : '<small>点头像筛选关联 · 点 × 移出</small>'}</div><div class="tb-m-team-circles"></div>`;
      const clearFocusBtn = teamStrip.querySelector('.tb-m-clear-focus');
      if (clearFocusBtn) {
        clearFocusBtn.addEventListener('click', () => {
          mobileFocusId = null;
          void render();
        });
      }

      const circlesRow = teamStrip.querySelector('.tb-m-team-circles');
      for (const node of graph.teamNodes) {
        const item = document.createElement('div');
        item.className = `tb-m-team-item${mobileFocusId === node.id ? ' is-focused' : ''}`;

        const focusBtn = document.createElement('button');
        focusBtn.type = 'button';
        focusBtn.className = 'tb-m-team-btn';
        focusBtn.setAttribute('aria-pressed', String(mobileFocusId === node.id));
        const av = document.createElement('span');
        av.className = 'tb-avatar tb-avatar-sm';
        av.appendChild(createAvatarMedia(node));
        const slotTag = document.createElement('span');
        slotTag.className = 'tb-node-badge tb-badge-team';
        slotTag.textContent = `#${node.slot}`;
        av.appendChild(slotTag);
        focusBtn.appendChild(av);

        const nm = document.createElement('span');
        nm.className = 'tb-m-team-name';
        nm.textContent = node.zh || node.en;
        focusBtn.appendChild(nm);

        focusBtn.addEventListener('click', () => {
          mobileFocusId = mobileFocusId === node.id ? null : node.id;
          void render();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'tb-m-team-del';
        delBtn.setAttribute('aria-label', `移出 ${node.zh || node.en}`);
        delBtn.textContent = '×';
        delBtn.addEventListener('click', () => removeMember(node.id));

        item.appendChild(focusBtn);
        item.appendChild(delBtn);
        circlesRow.appendChild(item);
      }
      mobileBoard.appendChild(teamStrip);

      // Mobile segmented tabs: 推荐队友 (solid green) vs 劣势对手 (dashed amber)
      const tabBar = document.createElement('div');
      tabBar.className = 'tb-m-tabs';
      tabBar.innerHTML = `
        <button type="button" class="tb-m-tab tb-m-tab-mate${mobileTab === 'teammate' ? ' is-active' : ''}" data-m-tab="teammate">推荐队友</button>
        <button type="button" class="tb-m-tab tb-m-tab-counter${mobileTab === 'counter' ? ' is-active' : ''}" data-m-tab="counter">劣势对手</button>
      `;
      tabBar.querySelectorAll('[data-m-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          mobileTab = btn.dataset.mTab;
          void render();
        });
      });
      mobileBoard.appendChild(tabBar);

      const pool = mobileTab === 'teammate' ? graph.teammateNodes : graph.counterNodes;
      const visiblePool = mobileFocusId
        ? pool.filter(node => node.connectedTeamIds.includes(mobileFocusId))
        : pool;

      const listGrid = document.createElement('div');
      listGrid.className = `tb-m-grid tb-m-grid-${mobileTab}`;

      if (!visiblePool.length) {
        listGrid.innerHTML = `<p class="empty">${mobileFocusId ? '该队员暂无对应条目，点击上方“显示全队”查看全部。' : '当前快照暂无数据。'}</p>`;
      } else {
        const isFull = teamIds.length >= MAX_TEAM_SIZE;
        for (const node of visiblePool) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `tb-m-card tb-m-card-${mobileTab}`;
          card.disabled = isFull;

          const av = document.createElement('span');
          av.className = 'tb-avatar tb-avatar-sm';
          av.appendChild(createAvatarMedia(node));
          if (node.degree >= 2) {
            const pill = document.createElement('span');
            pill.className = `tb-node-badge ${mobileTab === 'teammate' ? 'tb-badge-synergy' : 'tb-badge-threat'}`;
            pill.textContent = `×${node.degree}`;
            av.appendChild(pill);
          }
          card.appendChild(av);

          const linkedNames = node.connectedTeamIds
            .map(tid => lookup.get(tid)?.zh || lookup.get(tid)?.en || tid)
            .slice(0, 2)
            .join('、') + (node.connectedTeamIds.length > 2 ? '…' : '');
          const statPct = mobileTab === 'teammate' ? percent(node.maxShare) : percent(node.maxProbability);

          const info = document.createElement('span');
          info.className = 'tb-m-card-info';
          info.innerHTML = `<strong>${escape(node.zh || node.en)}</strong><small>${statPct} · ${escape(linkedNames)}</small>`;
          card.appendChild(info);

          const addIcon = document.createElement('span');
          addIcon.className = `tb-m-action-icon ${isFull ? 'tb-m-full' : 'tb-m-add'}`;
          addIcon.textContent = isFull ? '满' : '＋';
          card.appendChild(addIcon);

          card.addEventListener('click', () => {
            if (!isFull) addMember(node.id);
          });
          listGrid.appendChild(card);
        }
      }
      mobileBoard.appendChild(listGrid);
    }

    shell.appendChild(mobileBoard);
    container.appendChild(shell);
  }

  return {
    render,
    addMember,
    removeMember,
    setTeam,
    getTeam,
    onSnapshotChange() {
      detailsById = new Map();
      snapshotKey = currentSnapKey();
      return render();
    }
  };
}
