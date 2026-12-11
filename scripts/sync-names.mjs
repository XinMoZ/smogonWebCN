import { isMain } from './cli.mjs';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { pinyin } from 'pinyin-pro';
import { fetchJSON } from './network.mjs';
import { toId } from '../src/search.mjs';

const endpoint = 'https://graphql.pokeapi.co/v1beta2';
export function indexed(entry) {
  if (!entry.zh) return entry;
  const syllables = pinyin(entry.zh.normalize('NFKC'), { toneType: 'none', type: 'array', nonZh: 'consecutive' });
  return { ...entry, pinyin: syllables.join(' '), initials: syllables.map(word => /^[a-z]/i.test(word) ? word[0] : '').join('') };
}
const save = (path, data) => writeFile(path, JSON.stringify(data) + '\n', 'utf8');
const languages = '(where: {language_id: {_in: [9,12]}})';
const display = (row, field) => ({ en: row[field]?.find(name => name.language_id === 9)?.name || row.name, zh: row[field]?.find(name => name.language_id === 12)?.name });
export async function syncNames() {
  await mkdir('public/data', { recursive: true });
  const species = (await fetchJSON(endpoint, { query: `{ pokemonspecies { id name pokemonspeciesnames${languages} { name language_id } } }` })).data.pokemonspecies;
  const forms = (await fetchJSON(endpoint, { query: `{ pokemonform { name form_name pokemonformnames${languages} { name pokemon_name language_id } } }` })).data.pokemonform;
  const dex = await fetchJSON('https://play.pokemonshowdown.com/data/pokedex.json');
  const byNumber = new Map(species.map(row => [row.id, display(row,'pokemonspeciesnames')]));
  const formMap = new Map(forms.map(row => [toId(row.name), row]));
  const additional = JSON.parse(await readFile(new URL('./form-labels.json',import.meta.url),'utf8'));
  const suffixes = { Alola:'阿罗拉', Galar:'伽勒尔', Hisui:'洗翠', Paldea:'帕底亚', Therian:'灵兽', Incarnate:'化身', Mega:'超级', 'Mega-X':'超级 X', 'Mega-Y':'超级 Y', Gmax:'超极巨化', Primal:'原始', Origin:'起源', Wash:'清洗', Heat:'加热', Frost:'结冰', Fan:'旋转', Mow:'切割', Attack:'攻击', Defense:'防御', Speed:'速度', 'Wellspring':'水井面具', 'Hearthflame':'火灶面具', 'Cornerstone':'础石面具', 'Teal':'碧草面具', 'Unbound':'解放', 'Resolute':'觉悟', 'Sky':'天空', 'Land':'陆地', 'Black':'暗黑', 'White':'焰白', 'Crowned':'剑盾之王', 'Complete':'完全体', '10%':'10%', '50%':'50%', 'Dusk-Mane':'黄昏之鬃', 'Dawn-Wings':'拂晓之翼', Ultra:'究极', 'Rapid-Strike':'连击流', 'Single-Strike':'一击流', 'Sunny':'太阳', 'Rainy':'雨水', 'Snowy':'雪云', 'Blade':'刀剑', 'Shield':'盾牌', 'School':'鱼群', 'Solo':'单独', 'Busted':'现形', 'Disguised':'画皮', 'Noice':'解冻头', 'Ice':'结冻头', 'Hangry':'空腹', 'Full-Belly':'满腹', 'Hero':'全能', 'Zero':'平凡', 'Pirouette':'舞步', 'Aria':'歌声', 'Male':'雄性', 'Female':'雌性', 'Small':'小尺寸', 'Large':'大尺寸', 'Super':'特大尺寸', 'Average':'普通尺寸', 'Low-Key':'低调', 'Amped':'高调', 'Roaming':'徒步', 'Chest':'宝箱', 'Combat':'斗战种', 'Blaze':'火炽种', 'Aqua':'水澜种', 'Paldea-Combat':'帕底亚斗战种', 'Paldea-Blaze':'帕底亚火炽种', 'Paldea-Aqua':'帕底亚水澜种', 'Bloodmoon':'赫月', 'O':'原始', 'F':'最终', 'Three-Segment':'三节', 'Two-Segment':'两节', 'Four':'四只', 'Three':'三只', 'Eternal':'永恒之花', 'White-Striped':'白条纹', 'Blue-Striped':'蓝条纹', 'Red-Striped':'红条纹', 'Bond':'牵绊', 'Ash':'小智', 'Terastal':'太晶', 'Stellar':'星晶', 'Tera':'太晶', 'Rock-Star':'摇滚巨星', 'Belle':'贵妇', 'Pop-Star':'偶像', 'PhD':'博士', 'Libre':'面罩摔角手', 'Cosplay':'换装', 'Partner':'搭档', 'Starter':'初始', 'Original':'初始', 'Antique':'真品', 'Artisan':'高档', 'Own-Tempo':'我行我素', 'Superhero':'超级英雄' };
  Object.assign(suffixes,additional);
  const label = forme => {
    if(suffixes[forme]) return suffixes[forme];
    if(suffixes[forme.replace(/ /g,'-')]) return suffixes[forme.replace(/ /g,'-')];
    for(const tail of ['-Gmax','-Tera','-Totem','-Mega']) if(forme.endsWith(tail)) {
      const prefix=label(forme.slice(0,-tail.length));
      if(prefix) return `${prefix}·${suffixes[tail.slice(1)]}`;
    }
    return undefined;
  };
  const pokemon = Object.entries(dex).map(([id, row]) => {
    const num=row.num || dex[toId(row.baseSpecies||'')]?.num;
    const base = byNumber.get(num);
    const form = formMap.get(id);
    const chinese = form?.pokemonformnames.find(name => name.language_id === 12);
    let zh = base?.zh;
    if (row.forme && zh) {
      // PokeAPI form names are authoritative where available; base-name aliases stay searchable.
      if (chinese?.pokemon_name) zh = chinese.pokemon_name;
      else zh += `（${chinese?.name || label(row.forme) || row.forme}）`;
    }
    return indexed({ id, kind:'pokemon', en:row.name, zh, aliases:base?.zh && row.forme ? [base.zh, toId(base.en), pinyin(base.zh,{toneType:'none'}), pinyin(base.zh,{pattern:'first',toneType:'none'}).replace(/\s/g,'')] : [], speciesNumber:num, partialTranslation:!!(zh && row.forme && !chinese?.pokemon_name && !chinese?.name && !label(row.forme)) });
  });
  const catalog = { pokemon };
  for (const [kind, table, field] of [['move','move','movenames'],['item','item','itemnames'],['ability','ability','abilitynames'],['nature','nature','naturenames'],['type','type','typenames']]) {
    const rows = (await fetchJSON(endpoint, { query: `{ ${table} { id name ${field}${languages} { name language_id } } }` })).data[table];
    const unique = new Map();
    for(const row of rows) {
      const entry=indexed({ id:toId(row.name), kind, ...display(row,field) });
      if(!unique.has(entry.id) || (!unique.get(entry.id).zh && entry.zh)) unique.set(entry.id,entry);
    }
    catalog[kind] = [...unique.values()];
  }
  // Canonical Smogon pseudo-values have no PokeAPI entry.
  catalog.item.push(indexed({id:'nothing',kind:'item',en:'None',zh:'无道具'}));
  catalog.move.push(indexed({id:'nothing',kind:'move',en:'None',zh:'无招式'}));
  const hidden=catalog.move.find(row=>row.id==='hiddenpower');
  for(const type of catalog.type.filter(row=>!['normal','fairy','stellar','unknown','shadow'].includes(row.id))) {
    catalog.move.push(indexed({id:`hiddenpower${type.id}`,kind:'move',en:`${hidden.en} ${type.en}`,zh:hidden.zh && type.zh ? `${hidden.zh}（${type.zh}）` : undefined}));
  }
  await save('public/data/names.json',pokemon);
  await save('public/data/catalog.json',catalog);
  const report = { generatedAt:new Date().toISOString(), source:endpoint, counts:Object.fromEntries(Object.entries(catalog).map(([kind,rows])=>[kind,{total:rows.length,chinese:rows.filter(row=>row.zh).length}])), missingPokemon:pokemon.filter(row=>!row.zh || row.partialTranslation).map(row=>({id:row.id,en:row.en,zh:row.zh})) };
  await save('public/data/localization-report.json',report);
  console.log(JSON.stringify(report.counts));
  return catalog;
}
if (isMain(import.meta.url)) await syncNames();
