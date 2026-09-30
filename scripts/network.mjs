import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const hosts = new Set(['www.smogon.com', 'graphql.pokeapi.co', 'pokeapi.co', 'raw.githubusercontent.com', 'play.pokemonshowdown.com']);
export async function cachedFetch(url, { query, refresh = false } = {}) {
  if (!hosts.has(new URL(url).hostname)) throw Error(`未授权的数据源：${url}`);
  const key = createHash('sha256').update(url + (query || '')).digest('hex');
  const path = `data/raw/cache/${key}.txt`;
  if (!refresh) { try { return await readFile(path, 'utf8'); } catch {} }
  console.log(`GET ${url}${query ? ' (read-only GraphQL query via POST)' : ''}`);
  let error;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(90000), ...(query ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) } : {}) });
      if (!response.ok) throw Error(`HTTP ${response.status}: ${url}`);
      const text = await response.text();
      if (query && JSON.parse(text).errors) throw Error(JSON.stringify(JSON.parse(text).errors));
      await mkdir('data/raw/cache', { recursive: true });
      await writeFile(path, text, 'utf8');
      return text;
    } catch (caught) { error = caught; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1))); }
  }
  throw error;
}
export const fetchJSON = async (url, options) => JSON.parse(await cachedFetch(url, options));
