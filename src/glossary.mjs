const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const versions = {
  'scarlet-violet': '朱／紫',
  'sword-shield': '剑／盾',
  'sun-moon': '太阳／月亮',
  'ultra-sun-ultra-moon': '究极之日／究极之月',
  'lets-go-pikachu-lets-go-eevee': 'Let’s Go! 皮卡丘／伊布',
  'brilliant-diamond-shining-pearl': '晶灿钻石／明亮珍珠',
  'legends-arceus': '传说 阿尔宙斯'
};

const types = {
  Normal: '一般',
  Fire: '火',
  Water: '水',
  Grass: '草',
  Electric: '电',
  Ice: '冰',
  Fighting: '格斗',
  Poison: '毒',
  Ground: '地面',
  Flying: '飞行',
  Psychic: '超能力',
  Bug: '虫',
  Rock: '岩石',
  Ghost: '幽灵',
  Dragon: '龙',
  Dark: '恶',
  Steel: '钢',
  Fairy: '妖精',
  Stellar: '星晶'
};

const categories = {
  Physical: { zh: '物理', slug: 'physical' },
  Special: { zh: '特殊', slug: 'special' },
  Status: { zh: '变化', slug: 'status' }
};

const kindLabels = {
  move: '招式词典',
  item: '道具词典',
  ability: '特性词典'
};

function renderMoveMechanics(m) {
  const typeZh = types[m.type] || m.type;
  const typeSlug = types[m.type] ? String(m.type).toLowerCase() : 'unknown';
  const cat = categories[m.category] || { zh: m.category, slug: 'status' };
  const power = m.power === 0 ? '—' : escape(m.power);
  const powerTitle = m.power === 0 ? ' title="变化招式或可变威力"' : '';
  const accuracy = m.accuracy === true ? '必中' : `${escape(m.accuracy)}%`;
  const accuracyTitle = m.accuracy === true ? ' title="必中／不进行命中检定"' : '';
  const priority = Number(m.priority) > 0 ? `+${escape(m.priority)}` : escape(m.priority);

  return `<div class="mechanics-grid" aria-label="招式基础参数">
    <div class="mech-tile">
      <span class="mech-tile-label">属性</span>
      <span class="sr-only">属性：${escape(typeZh)}</span>
      <span class="mech-tile-value"><span class="type-badge type-${typeSlug}">${escape(typeZh)}</span></span>
    </div>
    <div class="mech-tile">
      <span class="mech-tile-label">分类</span>
      <span class="mech-tile-value"><span class="cat-badge cat-${cat.slug}">${escape(cat.zh)}</span></span>
    </div>
    <div class="mech-tile"${powerTitle}>
      <span class="mech-tile-label">威力</span>
      <span class="mech-tile-value">${power}</span>
    </div>
    <div class="mech-tile"${accuracyTitle}>
      <span class="mech-tile-label">命中</span>
      <span class="mech-tile-value">${accuracy}</span>
    </div>
    <div class="mech-tile">
      <span class="mech-tile-label">PP</span>
      <span class="mech-tile-value">${escape(m.pp)}</span>
    </div>
    <div class="mech-tile">
      <span class="mech-tile-label">优先度</span>
      <span class="mech-tile-value">${priority}</span>
    </div>
  </div>`;
}

export function renderGlossary(entry, effect = {}) {
  const m = effect.move;
  const mechanics = m ? renderMoveMechanics(m) : '';
  const text = effect.text || effect.battleText;
  const provider = effect.battleSource?.includes('graphql.pokeapi.co') ? 'PokéAPI' : 'Showdown';
  const source = effect.text
    ? (effect.source === 'local'
      ? '词条说明'
      : `PokéAPI${effect.language === 'en' ? ' · 英文回退' : ''}${effect.version ? ` · ${versions[effect.version] || effect.version}` : ''}`)
    : `${provider} · 英文回退`;

  const extra = effect.battleText
    ? `<section class="stat-group">
        <div class="stat-group-head"><h3>${provider === 'Showdown' ? 'Smogon 对战说明' : '对战详解'}</h3></div>
        ${effect.battleTextZh
          ? `<p class="glossary-text">${escape(effect.battleTextZh)}</p><p class="detail-note">社区中文译文${effect.battleTranslationKind === 'summary' ? ' · 中文摘要，完整细节请查看英文原文' : ''}</p>`
          : '<p class="detail-note">此词条暂无与上游原文匹配的中文译文。</p>'}
        <details><summary>查看英文原文</summary><p>${escape(effect.battleText)}</p></details>
      </section>`
    : '';

  const kindBadge = entry.kind && kindLabels[entry.kind]
    ? `<div class="detail-badges"><span class="meta-badge meta-badge-accent">${escape(kindLabels[entry.kind])}</span></div>`
    : '';

  return `<article class="detail-card">
    <div class="detail-hero">
      <div class="detail-title-group">
        <h2>${escape(entry.zh || entry.en)}</h2>
        <p class="detail-en">${escape(entry.en)}</p>
        ${kindBadge}
      </div>
    </div>
    ${mechanics}
    <div class="glossary-body">
      <section class="stat-group">
        <div class="stat-group-head"><h3>效果说明</h3></div>
        <p class="glossary-text">${escape(text || '上游尚未收录该词条的效果说明。')}</p>
        ${text ? `<p class="detail-note">${escape(source)}</p>` : ''}
        ${effect.variantNote ? `<p class="detail-note">${escape(effect.variantNote)}</p>` : ''}
      </section>
      ${extra}
    </div>
    <p class="detail-note detail-footer-note">词典说明与参数参考上游资料，不随当前分级切换。历史世代、Champions 与特殊赛制的实际效果及可用性可能不同。</p>
  </article>`;
}
