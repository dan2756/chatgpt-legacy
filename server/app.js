// Request handling shared by the local app (server/index.js) and the Vercel function (api/index.js).
// A "deployment" decides where credentials live and how requests are protected; see local.js and hosted.js.
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AuthError } from './auth.js';
import { listModels, streamChat } from './inference.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PAGE = path.join(ROOT, 'server', 'page.html');
const VENDOR = {
  '/vendor/marked.umd.js': 'node_modules/marked/lib/marked.umd.js',
  '/vendor/purify.min.js': 'node_modules/dompurify/dist/purify.min.js',
  '/vendor/highlight.min.js': 'node_modules/@highlightjs/cdn-assets/highlight.min.js',
};
export const VENDOR_FILES = VENDOR;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');
const MAX_BODY = 4 * 1024 * 1024;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const json = (res, status, data) => send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json' });
const redirect = (res, location) => send(res, 302, '', { Location: location });

async function readBody(req) {
  // Vercel's Node runtime may already have parsed the body.
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    return JSON.parse(String(req.body) || '{}');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

function validMessages(messages) {
  return Array.isArray(messages)
    && messages.length > 0
    && messages.every((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    && messages.at(-1).role === 'user';
}

export function createApp(deployment) {
  async function servePage(req, res, view) {
    const html = await fs.readFile(PAGE, 'utf8');
    const bootstrap = JSON.stringify({
      csrf: deployment.csrfToken(req, res),
      view,
      session: await deployment.session(req),
      features: deployment.features,
    }).replace(/</g, '\\u003c');
    send(res, 200, html.replace('__BOOTSTRAP__', bootstrap), {
      'Content-Type': TYPES['.html'],
      'Content-Security-Policy': CSP,
      'Referrer-Policy': 'no-referrer',
    });
  }

  async function serveStatic(res, pathname) {
    const file = VENDOR[pathname] ? path.join(ROOT, VENDOR[pathname]) : path.join(PUBLIC, pathname);
    if (!file.startsWith(PUBLIC + path.sep) && !VENDOR[pathname]) return send(res, 404, 'Not found');
    try {
      const data = await fs.readFile(file);
      send(res, 200, data, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    } catch {
      send(res, 404, 'Not found');
    }
  }

  async function handleChat(req, res) {
    const { model, messages, persona } = await readBody(req);
    if (typeof model !== 'string' || !model || !validMessages(messages)) return json(res, 400, { error: 'Invalid request' });

    const credentials = deployment.credentials(req);
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const emit = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    try {
      for await (const delta of streamChat({ model, messages, persona: Boolean(persona), signal: controller.signal, credentials })) {
        emit({ t: 'delta', v: delta });
      }
      emit({ t: 'done' });
    } catch (err) {
      if (!controller.signal.aborted) emit({ t: 'error', message: err.message, terminal: Boolean(err.terminal) });
    }
    res.end();
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://app');
    const { pathname } = url;
    const isApi = pathname.startsWith('/api/');

    if (isApi && !deployment.checkCsrf(req)) return json(res, 403, { error: 'Forbidden' });
    if (req.method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
      return json(res, 415, { error: 'Expected JSON' });
    }

    if (req.method === 'GET') {
      if (pathname === '/') return redirect(res, (await deployment.session(req)).authenticated ? '/chat' : '/auth/login');
      if (pathname === '/chat') {
        if (!(await deployment.session(req)).authenticated) return redirect(res, '/auth/login');
        return servePage(req, res, 'chat');
      }
      if (pathname === '/auth/login') {
        if ((await deployment.session(req)).authenticated) return redirect(res, '/chat');
        return servePage(req, res, 'login');
      }
      if (pathname === '/auth/chatgpt' && deployment.features.chatgptSignIn) {
        if (url.searchParams.get('csrf') !== deployment.csrfToken(req, res)) return redirect(res, '/auth/login');
        return redirect(res, await deployment.startChatGPTSignIn());
      }
      if (pathname === '/auth/callback' && deployment.features.chatgptSignIn) {
        try {
          await deployment.handleCallback(url.searchParams);
          return redirect(res, '/chat?welcome=1');
        } catch (err) {
          return redirect(res, `/auth/login?error=${encodeURIComponent(err.message)}`);
        }
      }
      if (pathname === '/api/session') return json(res, 200, await deployment.session(req));
      if (pathname === '/api/models') return json(res, 200, await listModels(deployment.credentials(req)));
      if (deployment.serveStatic) return serveStatic(res, pathname);
    }

    if (req.method === 'POST') {
      if (pathname === '/api/auth/apikey') {
        const { apiKey } = await readBody(req);
        await deployment.saveApiKey(req, res, apiKey);
        return json(res, 200, { authenticated: true, mode: 'apikey', user: null });
      }
      if (pathname === '/api/auth/logout') {
        await deployment.logout(req, res);
        return json(res, 200, { ok: true });
      }
      if (pathname === '/api/chat') return handleChat(req, res);
    }
    return send(res, 404, 'Not found');
  }

  return async function handle(req, res) {
    try {
      await route(req, res);
    } catch (err) {
      if (res.headersSent) return res.end();
      const status = err.status || (err.terminal ? 401 : err instanceof AuthError ? 400 : 502);
      json(res, status, { error: err.message, terminal: Boolean(err.terminal) });
    }
  };
}
