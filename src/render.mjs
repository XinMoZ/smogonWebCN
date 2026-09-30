const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const percent=value=>`${(value*100).toFixed(2)}%`;
function expand(rows,render) {
  return rows.slice(0,8).map(render).join('')+(rows.length>8?`<details><summary>展开其他 ${rows.length-8} 项</summary>${rows.slice(8).map(render).join('')}</details>`:'');
}
export const renderRows=rows=>expand(rows,row=>`<div class="stat-row"><span>${escape(row.zh||row.name)}${row.zh?` <small>${escape(row.name)}</small>`:''}</span><strong>${percent(row.share)}</strong><span class="bar" style="width:${Math.max(0,Math.min(100,row.share*100))}%"></span></div>`);
export const renderCounters=rows=>expand(rows,row=>`<p class="detail-note">${escape(row.zh||row.name)}${row.zh?` / ${escape(row.name)}`:''} · 遭遇结果比例 ${percent(row.probability)} · 偏差 ${percent(row.deviation)} · 加权遭遇 ${row.encounters.toFixed(1)}</p>`);
