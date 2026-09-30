export const normalize = value => String(value).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

export function search(entries, query) {
  const needle = normalize(query);
  if (!needle) return entries;
  return entries.map(entry => {
    const fields = [entry.id, entry.en, entry.zh, entry.pinyin, entry.initials, ...(entry.aliases || [])].filter(Boolean).map(normalize);
    const score = fields.some(field => field === needle) ? 3 : fields.some(field => field.startsWith(needle)) ? 2 : fields.some(field => field.includes(needle)) ? 1 : 0;
    return { entry, score };
  }).filter(result => result.score).sort((a, b) => b.score - a.score).map(result => result.entry);
}

export function toId(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}
