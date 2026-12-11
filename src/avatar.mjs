import { toId } from './search.mjs';

const HYPHENATED_SPECIES = new Set([
  'ho-oh',
  'porygon-z',
  'jangmo-o',
  'hakamo-o',
  'kommo-o',
  'wo-chien',
  'chien-pao',
  'ting-lu',
  'chi-yu',
  'type: null'
]);

const AVATAR_PALETTES = [
  ['#1b764e', '#34d399'],
  ['#2563eb', '#60a5fa'],
  ['#7c3aed', '#a78bfa'],
  ['#c2410c', '#fb923c'],
  ['#0f766e', '#2dd4bf'],
  ['#be185d', '#f472b6'],
  ['#a16207', '#facc15'],
  ['#4338ca', '#818cf8']
];

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

export function spriteSlug(entry) {
  const en = String(entry?.en || entry?.id || '').trim();
  const lower = en.toLowerCase();
  if (!en) return '';
  if (HYPHENATED_SPECIES.has(lower)) return toId(en);
  if (lower === 'nidoran-f' || lower === 'nidoran♀') return 'nidoranf';
  if (lower === 'nidoran-m' || lower === 'nidoran♂') return 'nidoranm';
  const parts = en.split('-');
  if (parts.length === 1) return toId(en);
  const base = toId(parts[0]);
  const form = toId(parts.slice(1).join(''));
  return form ? `${base}-${form}` : base;
}

export function spriteUrls(entry) {
  const slug = spriteSlug(entry);
  const id = entry?.id || toId(entry?.en || '');
  const urls = [];
  if (slug) urls.push(`https://play.pokemonshowdown.com/sprites/dex/${slug}.png`);
  if (id && id !== slug) urls.push(`https://play.pokemonshowdown.com/sprites/dex/${id}.png`);
  if (slug) urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`);
  return urls;
}

export function avatarPalette(id) {
  let hash = 0;
  for (const ch of String(id || '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export function avatarMonogram(entry) {
  const zh = String(entry?.zh || '').replace(/（.*?）|\(.*?\)/g, '').trim();
  if (zh) return zh.slice(0, 2);
  const en = String(entry?.en || entry?.id || '?').trim();
  return en.slice(0, 2).toUpperCase();
}

export function renderAvatarHtml(entry, sizeClass = '') {
  const id = entry?.id || toId(entry?.en || '');
  const [c1, c2] = avatarPalette(id);
  const monogram = avatarMonogram(entry);
  const urls = spriteUrls({ id, en: entry?.en || id });
  const alt = escape(entry?.zh || entry?.en || id);
  const imgTag = urls.length
    ? `<img class="poke-avatar-img" src="${escape(urls[0])}" data-fallbacks="${escape(urls.slice(1).join('|'))}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  return `<span class="poke-avatar ${sizeClass}" style="background:linear-gradient(135deg,${c1},${c2})" aria-hidden="true"><span class="poke-avatar-fallback">${escape(monogram)}</span>${imgTag}</span>`;
}

export function hydrateAvatars(root) {
  if (!root) return;
  root.querySelectorAll('img.poke-avatar-img:not([data-bound])').forEach(img => {
    img.dataset.bound = 'true';
    const fallbacks = (img.dataset.fallbacks || '').split('|').filter(Boolean);
    let idx = 0;
    const onLoad = () => { img.dataset.loaded = 'true'; };
    const onError = () => {
      if (idx < fallbacks.length) {
        img.src = fallbacks[idx++];
      } else {
        img.hidden = true;
      }
    };
    img.addEventListener('load', onLoad);
    img.addEventListener('error', onError);
    if (img.complete) {
      if (img.naturalWidth > 0) onLoad();
      else onError();
    }
  });
}
