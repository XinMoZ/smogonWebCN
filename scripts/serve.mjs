import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { historyData } from './history-api.mjs';
import { startAutoUpdate } from './auto-update.mjs';

const root = resolve('.');
// Bind first; the background import must never delay browsing existing data.
let updater;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if(pathname==='/api/update-status') {
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(updater?.status||{running:false,error:null}));return;
    }
    if(pathname.startsWith('/api/stats/')) {
      if(req.method!=='GET') {res.writeHead(405).end();return;}
      const match=pathname.match(/^\/api\/stats\/(\d{4}-\d{2})\/([a-z0-9]+)-(\d+)\/(index|details-([0-7]))\.json$/);
      if(!match) {res.writeHead(400).end();return;}
      try {
        const value=await historyData(match[1],match[2],match[3],match[5]??null);
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(value));
      } catch(error) {res.writeHead(502,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({error:`历史数据获取失败：${error.message}`}));}
      return;
    }
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    // Only expose application assets, never project documents or raw imports.
    if (!(pathname === '/' || pathname === '/index.html' || /^\/(src|public)\//.test(pathname))) { res.writeHead(404).end(); return; }
    let content, compressed=false;
    try { content=await readFile(path); }
    catch(error) {
      if(extname(path)!=='.json'||error.code!=='ENOENT') throw error;
      content=await readFile(path+'.gz'); compressed=true;
    }
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...(compressed?{'Content-Encoding':'gzip'}:{}) }).end(content);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(5173, '127.0.0.1', async () => {
  console.log('Open http://127.0.0.1:5173');
  updater=await startAutoUpdate();
});
