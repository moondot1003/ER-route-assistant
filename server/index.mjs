import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, createOfficialApi } from './officialApi.mjs';
import { createLumiAgent, LumiError } from './lumiAgent.mjs';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const distRoot = resolve(projectRoot, 'dist');
const api = createOfficialApi();
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function readJsonBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16000) throw new LumiError('chat-request-too-large', 413);
  }
  try { return JSON.parse(body); } catch { throw new LumiError('invalid-chat-request'); }
}

export function createAppServer({ officialApi = api, staticRoot = distRoot, lumiAgent = createLumiAgent() } = {}) {
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.url === '/api/lumi/chat' && request.method === 'POST') {
      try {
        const input = await readJsonBody(request);
        const result = input.requestId === undefined ? await lumiAgent.start(input) : await lumiAgent.continue(input);
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(result));
      } catch (error) {
        response.writeHead(error instanceof LumiError ? error.status : 502, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({ error: error instanceof LumiError ? error.kind : 'gemini-unavailable' }));
      }
      return;
    }
    if (request.url === '/api/game-data' && request.method === 'GET') {
      try {
        const data = await officialApi.load();
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(data));
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 502;
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({ error: error instanceof ApiError ? error.kind : 'data-unavailable' }));
      }
      return;
    }
    if (request.url?.startsWith('/api/routes/') && request.method === 'GET') {
      try {
        const url = new URL(request.url, 'http://localhost');
        let data;
        if (url.pathname === '/api/routes/recommend') {
          const cursor = url.searchParams.get('next');
          if ([...url.searchParams.keys()].some((key) => key !== 'next')) throw new ApiError('invalid-route-cursor', 400);
          data = await officialApi.loadRoutePage(cursor === null ? null : Number(cursor));
        } else {
          const match = /^\/api\/routes\/(\d+)$/.exec(url.pathname);
          if (!match || url.search) throw new ApiError('invalid-route-id', 400);
          data = await officialApi.findRouteById(Number(match[1]));
          if (!data.route) {
            response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
            response.end(JSON.stringify({ error: 'route-not-in-search-range', pagesSearched: data.pagesSearched }));
            return;
          }
        }
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(data));
      } catch (error) {
        response.writeHead(error instanceof ApiError ? error.status : 502, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify({ error: error instanceof ApiError ? error.kind : 'route-unavailable' }));
      }
      return;
    }
    if (request.method !== 'GET' || !request.url || request.url.startsWith('/api/')) {
      response.writeHead(404); response.end(); return;
    }
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const candidate = resolve(staticRoot, `.${pathname}`);
    if (candidate !== staticRoot && !candidate.startsWith(staticRoot + sep)) { response.writeHead(404); response.end(); return; }
    try {
      const file = await readFile(candidate === staticRoot ? resolve(staticRoot, 'index.html') : candidate);
      response.writeHead(200, { 'Content-Type': candidate === staticRoot ? 'text/html' : mime[extname(candidate)] ?? 'application/octet-stream' });
      response.end(file);
    } catch { response.writeHead(404); response.end(); }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createAppServer().listen(Number(process.env.ER_SERVER_PORT ?? 8787), '127.0.0.1', () => {
    console.log('ER API backend listening on 127.0.0.1');
  });
}
