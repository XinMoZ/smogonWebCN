export function detailBucket(id) {
  let value=0;
  for(const char of id) value=(value*31+char.charCodeAt(0))>>>0;
  return value%8;
}
export function formatSeries(format) {
  if (/champions|champoins/.test(format)) return 'champions';
  return format.match(/^gen\d+/)?.[0] || 'other';
}
export function availableSeries(snapshots) {
  return [...new Set(snapshots.filter(row=>row.month!=='demo').map(row=>formatSeries(row.format)))].sort((a,b)=>a==='champions'?-1:b==='champions'?1:b.localeCompare(a,undefined,{numeric:true}));
}
export function availableMonths(snapshots,series) {
  return [...new Set(snapshots.filter(row=>row.month!=='demo'&&formatSeries(row.format)===series).map(row=>row.month))].sort().reverse();
}
export function retainSnapshots(snapshots,months) {
  const championsMonths=availableMonths(snapshots,'champions').slice(0,4);
  const otherMonths=[...months].sort().reverse().slice(0,1);
  return snapshots.filter(row=>(formatSeries(row.format)==='champions'?championsMonths:otherMonths).includes(row.month));
}
export function formatLabel(format,label=format) {
  if (formatSeries(format)!=='champions') return label;
  if (/champoins/.test(format)) return 'Champions OU（历史拼写）';
  return label.replace(/^\[Gen \d+\]\s*/, '');
}
export function availableFormats(snapshots,month,series) {
  const preferred=series==='champions'?'gen9championsou':series?`${series}ou`:'gen9ou';
  return [...new Set(snapshots.filter(item=>item.month===month&&(!series||formatSeries(item.format)===series)).map(item=>item.format))].sort((a,b)=>(a===preferred?-1:b===preferred?1:a.localeCompare(b)));
}
export function availableRatings(snapshots,month,format) {
  return [...new Set(snapshots.filter(item=>item.month===month&&item.format===format).map(item=>item.rating))].sort((a,b)=>a-b);
}
