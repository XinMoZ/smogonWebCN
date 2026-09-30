export function detailBucket(id) {
  let value=0;
  for(const char of id) value=(value*31+char.charCodeAt(0))>>>0;
  return value%8;
}
export function availableFormats(snapshots,month) {
  return [...new Set(snapshots.filter(item=>item.month===month).map(item=>item.format))].sort((a,b)=>(a==='gen9ou'?-1:b==='gen9ou'?1:a.localeCompare(b)));
}
export function availableRatings(snapshots,month,format) {
  return [...new Set(snapshots.filter(item=>item.month===month&&item.format===format).map(item=>item.rating))].sort((a,b)=>a-b);
}
