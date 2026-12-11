import { cachedFetch } from './network.mjs';

export const translationSource='https://github.com/SyaOtiLan/pokemon-showdown-zh-hans/blob/main/PSChina%20Server%20Translation%20SV-1.7.2.txt';
const url='https://raw.githubusercontent.com/SyaOtiLan/pokemon-showdown-zh-hans/main/PSChina%20Server%20Translation%20SV-1.7.2.txt';
export function parseTranslationPairs(source) {
  const dictionary=new Map();
  for(const match of source.matchAll(/^\s*("(?:\\.|[^"\\])*")\s*:\s*("(?:\\.|[^"\\])*")/gm)) {
    try {
      const en=JSON.parse(match[1]),zh=JSON.parse(match[2]);
      if(/\p{Script=Han}/u.test(zh)) dictionary.set(en,zh);
    } catch {}
  }
  return dictionary;
}
export async function battleTranslations() {
  const source=await cachedFetch(url,{refresh:true});
  if(!/@license\s+MIT/.test(source)||!/@author\s+AL、WyAK/.test(source)) throw Error('社区原始词库授权标记改变，停止自动导入。');
  const dictionary=parseTranslationPairs(source);
  if(dictionary.size<1000) throw Error('社区词库解析数量异常。');
  return dictionary;
}
export function translateBattle(dictionary,description) {
  if(!description)return {};
  if(dictionary.has(description.desc))return {battleTextZh:dictionary.get(description.desc),battleTranslationKind:'full',battleTranslationOriginal:description.desc,battleTranslationSource:translationSource};
  if(dictionary.has(description.shortDesc))return {battleTextZh:dictionary.get(description.shortDesc),battleTranslationKind:'summary',battleTranslationOriginal:description.shortDesc,battleTranslationSource:translationSource};
  return {};
}
