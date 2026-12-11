import { normalize, toId } from './search.mjs';

const STAT_LABELS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const IGNORED_ITEMS = new Set(['', 'none', 'nothing']);
const IGNORED_ABILITIES = new Set(['', 'none', 'noability']);
const IGNORED_TERA = new Set(['', 'none', 'nothing']);
const IGNORED_MOVES = new Set(['', 'none', 'nothing']);

function formatEvLine(evString) {
  const parts = String(evString || '').split('/').map(Number);
  if (parts.length !== 6 || parts.some(Number.isNaN)) return '';
  const items = parts
    .map((val, idx) => (val > 0 ? `${val} ${STAT_LABELS[idx]}` : ''))
    .filter(Boolean);
  return items.length ? `EVs: ${items.join(' / ')}` : '';
}

function formatSingleSet(id, detail, lookup, { legacy = false } = {}) {
  const info = lookup.get(id) || { id, en: id };
  const speciesName = info.en || id;

  const firstItem = (detail?.items || []).find(row => !IGNORED_ITEMS.has(toId(row.name)));
  const firstAbility = (detail?.abilities || []).find(row => !IGNORED_ABILITIES.has(toId(row.name)));
  const firstTera = (detail?.teraTypes || []).find(row => !IGNORED_TERA.has(toId(row.name)));
  const firstSpread = (detail?.spreads || [])[0];
  const moves = (detail?.moves || [])
    .filter(row => !IGNORED_MOVES.has(toId(row.name)))
    .slice(0, 4);

  const lines = [firstItem ? `${speciesName} @ ${firstItem.name}` : speciesName];
  if (firstAbility) lines.push(`Ability: ${firstAbility.name}`);
  if (firstTera) lines.push(`Tera Type: ${firstTera.name}`);

  if (firstSpread?.name) {
    const raw = String(firstSpread.name);
    const colon = raw.indexOf(':');
    const nature = colon >= 0 ? raw.slice(0, colon).trim() : '';
    const evPart = colon >= 0 ? raw.slice(colon + 1).trim() : raw;
    const evLine = formatEvLine(evPart);
    if (evLine) lines.push(evLine);
    if (!legacy && nature) lines.push(`${nature} Nature`);
  }

  for (const move of moves) {
    lines.push(`- ${move.name}`);
  }

  return lines.join('\n');
}

export function formatShowdownTeam(teamIds, detailsById, pokemonLookup, options = {}) {
  return (teamIds || [])
    .filter(Boolean)
    .map(id => formatSingleSet(id, detailsById?.get(id), pokemonLookup, options))
    .join('\n\n');
}

function extractSpeciesCandidate(headerLine) {
  let head = String(headerLine || '').trim();
  if (!head) return '';

  // Remove "@ Item" suffix
  const atIdx = head.indexOf('@');
  if (atIdx >= 0) head = head.slice(0, atIdx).trim();

  // Remove trailing Showdown gender markers "(M)" or "(F)"
  head = head.replace(/\s*\((M|F)\)\s*$/i, '').trim();

  // Standard Showdown "Nickname (Species)" format using ASCII parentheses
  const parenMatch = head.match(/\(([^()]+)\)\s*$/);
  if (parenMatch) {
    return parenMatch[1].trim();
  }

  return head;
}

export function parseShowdownTeam(text, catalogPokemon = [], maxTeamSize = 6) {
  const byId = new Map();
  const byZh = new Map();

  for (const entry of catalogPokemon) {
    if (!entry?.id) continue;
    byId.set(entry.id, entry.id);
    if (entry.en) byId.set(toId(entry.en), entry.id);
    if (entry.zh) byZh.set(normalize(entry.zh), entry.id);
  }

  const resolveCandidate = rawName => {
    const cleaned = String(rawName || '').trim();
    if (!cleaned) return null;
    const directId = byId.get(toId(cleaned));
    if (directId) return directId;
    const directZh = byZh.get(normalize(cleaned));
    if (directZh) return directZh;
    return null;
  };

  const blocks = String(text || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n+/)
    .map(block => block.split('\n').map(line => line.trim()).filter(Boolean))
    .filter(lines => lines.length > 0);

  const teamIds = [];
  const unmatched = [];
  const seen = new Set();

  for (const lines of blocks) {
    const firstLine = lines[0];
    // Try full stripped line first (handles Chinese forms like "土地云（灵兽形态）"),
    // then extract "(Species)" for "Nickname (Species) @ Item"
    let stripped = firstLine.replace(/\s*@.*$/, '').replace(/\s*\((M|F)\)\s*$/i, '').trim();
    let matchedId = resolveCandidate(stripped);
    if (!matchedId) {
      const extracted = extractSpeciesCandidate(firstLine);
      matchedId = resolveCandidate(extracted);
      if (!matchedId && extracted) stripped = extracted;
    }

    if (matchedId) {
      if (!seen.has(matchedId) && teamIds.length < maxTeamSize) {
        seen.add(matchedId);
        teamIds.push(matchedId);
      }
    } else if (stripped) {
      unmatched.push(stripped);
    }
  }

  return { teamIds, unmatched };
}
