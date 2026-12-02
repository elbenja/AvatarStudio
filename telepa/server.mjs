import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no key: the page says so */ }
const { status, move, session, sameOrigin } = await import('./handlers.mjs');

// The local server uses the same paths as the hosted page: /telepa/ and /api/telepa/.
const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const files = {
  '/telepa/': ['index.html', 'text/html'],
  '/telepa/app.js': ['app.js', 'text/javascript'],
  '/telepa/icons.js': ['icons.js', 'text/javascript'],
  '/telepa/style.css': ['style.css', 'text/css'],
  '/telepa/tokens.css': ['tokens.css', 'text/css'],
};
const posts = { '/api/telepa/move': [move, 16_384], '/api/telepa/session': [session, 40_000] };

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req, limit) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw new Error('Request too large');
  }
  return JSON.parse(body);
}

createServer(async (req, res) => {
  if (req.headers.host !== `${host}:${port}`) return json(res, 403, { error: 'Local access only.' });
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'");
  if (req.method === 'GET' && req.url === '/api/telepa/status') return json(res, ...status());
  if (req.method === 'POST' && Object.hasOwn(posts, req.url)) {
    if (!sameOrigin(req.headers)) return json(res, 403, { error: 'Start the round in Telepa.' });
    if (!process.env.OPENAI_API_KEY) return json(res, 503, { error: 'Add an OpenAI key to telepa/.env.' });
    const [handle, limit] = posts[req.url];
    const body = await readBody(req, limit).catch(() => null);
    return json(res, ...await handle(body));
  }
  if (req.method === 'GET' && (req.url === '/' || req.url === '/telepa')) {
    res.writeHead(302, { Location: '/telepa/' });
    return res.end();
  }
  if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
    const [file, type] = files[req.url];
    const content = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
    return res.end(content);
  }
  return json(res, 404, { error: 'Page not found.' });
}).listen(port, host, () => console.log(`Telepa is at ${origin}`));
