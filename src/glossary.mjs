const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const versions={'scarlet-violet':'朱／紫','sword-shield':'剑／盾','sun-moon':'太阳／月亮','ultra-sun-ultra-moon':'究极之日／究极之月','lets-go-pikachu-lets-go-eevee':"Let’s Go! 皮卡丘／伊布",'brilliant-diamond-shining-pearl':'晶灿钻石／明亮珍珠','legends-arceus':'传说 阿尔宙斯'};
const types={Normal:'一般',Fire:'火',Water:'水',Grass:'草',Electric:'电',Ice:'冰',Fighting:'格斗',Poison:'毒',Ground:'地面',Flying:'飞行',Psychic:'超能力',Bug:'虫',Rock:'岩石',Ghost:'幽灵',Dragon:'龙',Dark:'恶',Steel:'钢',Fairy:'妖精',Stellar:'星晶'};
export function renderGlossary(entry,effect={}) {
  const m=effect.move;
  const mechanics=m?`<p class="detail-note">属性：${escape(types[m.type]||m.type)} · 分类：${escape({Physical:'物理',Special:'特殊',Status:'变化'}[m.category]||m.category)}<br>威力：${m.power===0?'—（变化或可变威力）':escape(m.power)} · 命中：${m.accuracy===true?'必中／不进行命中检定':escape(m.accuracy)+'%'} · PP：${escape(m.pp)} · 优先度：${escape(m.priority)}</p>`:'';
  const text=effect.text||effect.battleText;
  const provider=effect.battleSource?.includes('graphql.pokeapi.co')?'PokéAPI':'Showdown';
  const source=effect.text?(effect.source==='local'?'词条说明':`PokéAPI${effect.language==='en'?' · 英文回退':''}${effect.version?` · ${versions[effect.version]||effect.version}`:''}`):`${provider} · 英文回退`;
  const extra=effect.battleText?`<section class="stat-group"><h3>${provider==='Showdown'?'Smogon 对战说明':'对战详解'}</h3>${effect.battleTextZh?`<p>${escape(effect.battleTextZh)}</p><p class="detail-note">社区中文译文${effect.battleTranslationKind==='summary'?' · 中文摘要，完整细节请查看英文原文':''}</p>`: '<p class="detail-note">此词条暂无与上游原文匹配的中文译文。</p>'}<details><summary>查看英文原文</summary><p>${escape(effect.battleText)}</p></details></section>`:'';
  return `<article class="detail-card"><h2>${escape(entry.zh||entry.en)}</h2><p>${escape(entry.en)}</p>${mechanics}<section class="stat-group"><h3>效果说明</h3><p>${escape(text||'上游尚未收录该词条的效果说明。')}</p>${text?`<p class="detail-note">${escape(source)}</p>`:''}${effect.variantNote?`<p>${escape(effect.variantNote)}</p>`:''}${extra}</section><p class="detail-note">词典说明与参数参考上游资料，不随当前分级切换。历史世代、Champions 与特殊赛制的实际效果及可用性可能不同。</p></article>`;
}
