const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const percent=value=>`${(value*100).toFixed(2)}%`;
function expand(rows,render) {
  return rows.slice(0,8).map(render).join('')+(rows.length>8?`<details><summary>展开其他 ${rows.length-8} 项</summary>${rows.slice(8).map(render).join('')}</details>`:'');
}
export const renderRows=(rows,{legacySpreads=false,kind}={})=>expand(rows,row=>{
  const id=toId(row.name);
  const entry=dictionaries.get(`${kind}:${id}`)||(['move','item','ability'].includes(kind)?shared.get(id):undefined);
  const name=legacySpreads?`EV: ${row.name.split(':').at(-1)}`:entry?.en||row.name;
  const zh=legacySpreads?`努力值：${row.name.split(':').at(-1)}`:row.zh||entry?.zh||(row.name==='noability'?'无特性':undefined);
  const mismatch=!row.zh&&entry&&entry.kind!==kind;
  const category={move:'招式',item:'道具',ability:'特性'}[entry?.kind];
  const label=`${escape(zh||name)}${zh?` <small>${escape(name)}</small>`:''}`;
  const term=entry&&['move','item','ability'].includes(entry.kind)?`<button class="term-link" data-term-kind="${entry.kind}" data-term-id="${escape(entry.id)}" title="查看效果说明">${label}</button>`:label;
  return `<div class="stat-row"><span>${term}${mismatch?` <small title="上游将此标识放在其他类别槽位；保留原始统计。">〔${category}标识〕</small>`:''}</span><strong>${percent(row.share)}</strong><span class="bar" style="width:${Math.max(0,Math.min(100,row.share*100))}%"></span></div>`;
});
export const renderCounters=rows=>expand(rows,row=>`<p class="detail-note">${escape(row.zh||row.name)}${row.zh?` / ${escape(row.name)}`:''} · 遭遇结果比例 ${percent(row.probability)} · 偏差 ${percent(row.deviation)} · 加权遭遇 ${row.encounters.toFixed(1)}</p>`);
import {toId} from './search.mjs';
const dictionaries=new Map();
const shared=new Map();
export function configureNames(catalog) {
  dictionaries.clear();shared.clear();
  for(const [kind,entries] of Object.entries(catalog))for(const entry of entries)for(const id of [entry.id,toId(entry.en)]) {
    const key=`${kind}:${id}`;
    if(!dictionaries.has(key)||(!dictionaries.get(key).zh&&entry.zh))dictionaries.set(key,entry);
    if(['move','item','ability'].includes(kind)&&(!shared.has(id)||(!shared.get(id).zh&&entry.zh)))shared.set(id,entry);
  }
}
