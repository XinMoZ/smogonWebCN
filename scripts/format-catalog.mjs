import { toId } from '../src/search.mjs';

export function parseFormats(source) {
  const formats = {};
  for (const match of source.matchAll(/^\t\{\r?\n([\s\S]*?)^\t\},/gm)) {
    const block = match[1];
    const name = block.match(/\bname:\s*["']([^"']+)["']/)?.[1];
    if (!name) continue;
    const rules = block.match(/\bruleset:\s*\[([\s\S]*?)\]/)?.[1] || '';
    formats[toId(name)] = { name, gameType:block.match(/gameType:\s*['"]([^'"]+)/)?.[1], rules:[...rules.matchAll(/['"]([^'"]+)['"]/g)].map(match=>match[1]) };
  }
  return formats;
}
export function isSixSingles(id, formats, seen = new Set()) {
  if (/doubles|vgc|bss|battlestadium|battlefestival|1v1|2v2|freeforall|multi|metronome/.test(id)) return false;
  if (seen.has(id)) return true;
  seen.add(id);
  const format = formats[id];
  const historicalSingles = new Set(['gen9pokebilitiesbh','gen9ultramixandmega','gen9staaabmons','gen9stabmonsmixandmega','gen9thelosersgame','gen9ousolgaleo','gen9badnboosted','gen9terastalcrescendo','gen9legendszaou','gen9champoinsou']);
  if (!format && historicalSingles.has(id)) return true;
  if (!format) return /^gen[1-9](?:ou|uu|ru|nu|pu|zu|lc|nfe|ubers|ubersuu|anythinggoes|nationaldex(?:ou|uu|ru|ubers|ubersuu|ag|monotype)?|monotype|cap|purehackmons|balancedhackmons|almostanyability|stabmons|mixandmega|godlygift|sharedpower|convergence|revelationmons|trademarked|championsou|championsuu|platinumou)$/.test(id);
  if (format.gameType && format.gameType !== 'singles') return false;
  for (const rule of format.rules) {
    const size = rule.match(/(?:Picked Team Size|Max Team Size|Min Team Size)\s*=\s*(\d+)/i);
    if (size && Number(size[1]) !== 6) return false;
    const parent = toId(rule);
    if (formats[parent] && !isSixSingles(parent,formats,new Set(seen))) return false;
  }
  return true;
}
