import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 14555;
const BASE = `http://127.0.0.1:${PORT}`;
let child;
let home;

before(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'chatgpt-legacy-server-'));
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), CHATGPT_LEGACY_HOME: home },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => child.stdout.once('data', resolve));
});

after(async () => {
  child.kill();
  await fs.rm(home, { recursive: true, force: true });
});

test('logged-out visitors land on the login page', async () => {
  const res = await fetch(`${BASE}/`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/auth/login');
  const page = await fetch(`${BASE}/auth/login`);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await page.text(), /"view":"login"/);
});

test('API calls without the page token are refused', async () => {
  assert.equal((await fetch(`${BASE}/api/session`)).status, 403);
  const res = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(res.status, 403);
});

test('requests for other host names are refused', async () => {
  const { default: http } = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/auth/login', headers: { Host: 'evil.example:1455' }, agent: false }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 421);
});

test('the page token unlocks the API', async () => {
  const html = await (await fetch(`${BASE}/auth/login`)).text();
  const csrf = JSON.parse(html.match(/<script type="application\/json" id="bootstrap">(.*?)<\/script>/)[1]).csrf;
  const res = await fetch(`${BASE}/api/session`, { headers: { 'x-legacy-csrf': csrf } });
  assert.deepEqual(await res.json(), { authenticated: false });
  const chat = await fetch(`${BASE}/chat`, { redirect: 'manual' });
  assert.equal(chat.headers.get('location'), '/auth/login');
});

test('a corrupt credentials file still serves the login page', async () => {
  await fs.writeFile(path.join(home, 'credentials.json'), '{not json');
  try {
    const login = await fetch(`${BASE}/auth/login`);
    assert.equal(login.status, 200);
    const html = await login.text();
    assert.match(html, /"view":"login"/);
    const csrf = JSON.parse(html.match(/<script type="application\/json" id="bootstrap">(.*?)<\/script>/)[1]).csrf;
    const session = await fetch(`${BASE}/api/session`, { headers: { 'x-legacy-csrf': csrf } });
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { authenticated: false });
  } finally {
    await fs.rm(path.join(home, 'credentials.json'), { force: true });
  }
});
