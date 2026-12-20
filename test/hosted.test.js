import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createMockServer } from '../scripts/mock-openai.js';

const mock = createMockServer({ delay: 0 });
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
process.env.CHATGPT_LEGACY_API_BASE = `http://127.0.0.1:${mock.address().port}/v1`;

const { createApp } = await import('../server/app.js');
const { hostedDeployment } = await import('../server/hosted.js');

const KEY = 'sk-test-0123456789abcdef';
let server;
let base;

before(async () => {
  server = http.createServer(createApp(hostedDeployment('x'.repeat(40))));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  mock.close();
});

// A tiny cookie jar, since fetch doesn't keep cookies.
function browser() {
  const jar = {};
  const call = async (path, init = {}) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(base + path, { redirect: 'manual', ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const [name, value] = pair.split('=');
      if (attrs.some((a) => a.trim() === 'Max-Age=0')) delete jar[name];
      else jar[name] = value;
    }
    return res;
  };
  return { jar, call };
}

async function openLogin(b) {
  const html = await (await b.call('/auth/login')).text();
  return JSON.parse(html.match(/id="bootstrap">(.*?)<\/script>/)[1]);
}

test('the login page offers API keys only and sets a CSRF cookie', async () => {
  const b = browser();
  const boot = await openLogin(b);
  assert.deepEqual(boot.features, { chatgptSignIn: false, hosted: true });
  assert.equal(b.jar.legacy_csrf, boot.csrf);
  assert.equal((await b.call('/auth/chatgpt')).status, 404);
});

test('API calls need the CSRF header to match the cookie', async () => {
  const b = browser();
  await openLogin(b);
  assert.equal((await b.call('/api/session')).status, 403);
  assert.equal((await b.call('/api/session', { headers: { 'x-legacy-csrf': 'wrong' } })).status, 403);
});

test('malformed cookies and CSRF headers are rejected without crashing', async () => {
  const login = await fetch(base + '/auth/login', { headers: { cookie: 'legacy_csrf=%' }, redirect: 'manual' });
  assert.equal(login.status, 200);
  assert.match(await login.text(), /"view":"login"/);

  const b = browser();
  const { csrf } = await openLogin(b);
  const unicode = 'é'.repeat(csrf.length);
  assert.equal(unicode.length, csrf.length);
  assert.notEqual(Buffer.byteLength(unicode), Buffer.byteLength(csrf));
  assert.equal((await b.call('/api/session', { headers: { 'x-legacy-csrf': unicode } })).status, 403);
});

test('an API key signs in through an encrypted cookie and chats', async () => {
  const b = browser();
  const { csrf } = await openLogin(b);
  const headers = { 'x-legacy-csrf': csrf, 'Content-Type': 'application/json' };

  const login = await b.call('/api/auth/apikey', { method: 'POST', headers, body: JSON.stringify({ apiKey: KEY }) });
  assert.equal(login.status, 200);
  assert.ok(b.jar.legacy_key, 'key cookie set');
  assert.ok(!decodeURIComponent(b.jar.legacy_key).includes(KEY), 'key is not stored in plain text');
  assert.match(login.headers.getSetCookie().join('\n'), /legacy_key=.*HttpOnly; Secure; SameSite=Strict/);

  assert.deepEqual(await (await b.call('/api/session', { headers })).json(), { authenticated: true, mode: 'apikey', user: null });
  assert.equal((await b.call('/chat')).status, 200);
  const { models } = await (await b.call('/api/models', { headers })).json();
  assert.ok(models.some((m) => m.id === 'gpt-4o'));

  const chat = await b.call('/api/chat', { method: 'POST', headers, body: JSON.stringify({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hello' }] }) });
  const events = (await chat.text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)));
  assert.equal(events.at(-1).t, 'done');
  assert.match(events.filter((e) => e.t === 'delta').map((e) => e.v).join(''), /Hello from \*\*gpt-4o\*\*/);

  await b.call('/api/auth/logout', { method: 'POST', headers, body: '{}' });
  assert.equal(b.jar.legacy_key, undefined);
  assert.equal((await b.call('/chat')).headers.get('location'), '/auth/login');
});

test('a tampered or foreign key cookie is ignored', async () => {
  const b = browser();
  const { csrf } = await openLogin(b);
  b.jar.legacy_key = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  assert.deepEqual(await (await b.call('/api/session', { headers: { 'x-legacy-csrf': csrf } })).json(), { authenticated: false });
  const models = await b.call('/api/models', { headers: { 'x-legacy-csrf': csrf } });
  assert.equal(models.status, 401);
});

test('a missing or short SESSION_SECRET refuses to start', () => {
  assert.throws(() => hostedDeployment(''), /SESSION_SECRET/);
  assert.throws(() => hostedDeployment('short'), /SESSION_SECRET/);
});
