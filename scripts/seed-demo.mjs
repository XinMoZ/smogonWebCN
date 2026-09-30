import { mkdir, writeFile } from 'node:fs/promises';
const names = [
  {id:'gholdengo',en:'Gholdengo',zh:'赛富豪',pinyin:'sai fu hao',initials:'sfh'},
  {id:'dragapult',en:'Dragapult',zh:'多龙巴鲁托',pinyin:'duo long ba lu tuo',initials:'dlblt'},
  {id:'greattusk',en:'Great Tusk',zh:'雄伟牙',pinyin:'xiong wei ya',initials:'xwy'},
  {id:'kingambit',en:'Kingambit',zh:'仆刀将军',pinyin:'pu dao jiang jun',initials:'pdjj'},
  {id:'landorustherian',en:'Landorus-Therian',zh:'土地云（灵兽）',pinyin:'tu di yun ling shou',initials:'tdyls',aliases:['土地云','tudiyun','tdy']}
];
const save = (path,value) => writeFile(path,JSON.stringify(value,null,2)+'\n','utf8');
await save('public/data/names.json',names);
await mkdir('public/stats/demo/gen9ou-1695',{recursive:true});
await save('public/data/manifest.json',{schemaVersion:1,formats:{gen9ou:'Gen 9 OU',gen9ubers:'Gen 9 Ubers',gen9uu:'Gen 9 UU',gen9nationaldex:'National Dex OU'},snapshots:[{month:'demo',format:'gen9ou',rating:1695,directory:'/public/stats/demo/gen9ou-1695'}]});
await save('public/stats/demo/gen9ou-1695/index.json',{demo:true,pokemon:names.map((entry,i)=>({...entry,rank:i+1,usage:0.25-i*0.035}))});
for(const entry of names) await save(`public/stats/demo/gen9ou-1695/${entry.id}.json`,{id:entry.id,moves:entry.id==='gholdengo'?[{name:'Make It Rain',zh:'淘金潮',share:.94},{name:'Shadow Ball',zh:'暗影球',share:.88},{name:'Recover',zh:'自我再生',share:.32}]:[],items:[{name:'Leftovers',zh:'吃剩的东西',share:.42},{name:'Choice Scarf',zh:'讲究围巾',share:.24}],abilities:[],spreads:[{name:'Timid:0/0/0/252/4/252',share:.35}],teraTypes:[{name:'Flying',zh:'飞行',share:.42}],teammates:[{name:'Gholdengo',zh:'赛富豪',share:.31}],counters:[]});
