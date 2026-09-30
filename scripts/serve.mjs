import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve('.');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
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
}).listen(5173, '127.0.0.1', () => console.log('Open http://127.0.0.1:5173'));
