import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { createMockServer } from '../scripts/mock-openai.js';

const home = await fs.mkdtemp(path.join(os.tmpdir(), 'chatgpt-legacy-'));
const mock = createMockServer({ delay: 0 });
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
process.env.CHATGPT_LEGACY_HOME = home;
process.env.CHATGPT_LEGACY_API_BASE = `http://127.0.0.1:${mock.address().port}/v1`;

const auth = await import('../server/auth.js');
const { listModels, streamChat } = await import('../server/inference.js');

async function collect(model, content = 'hi there') {
  let text = '';
  for await (const delta of streamChat({ model, messages: [{ role: 'user', content }] })) text += delta;
  return text;
}

async function usePlanCredential() {
  await fs.writeFile(path.join(home, 'credentials.json'), JSON.stringify({
    mode: 'chatgpt',
    client_id: 'oaiapp_test',
    access_token: 'sk-plan-access',
    refresh_token: 'rt',
    expires_at: Date.now() + 3_600_000,
    earliest_refresh_at: 0,
    user: { email: 'someone@example.com' },
  }));
}

before(async () => {
  await auth.setApiKey('sk-test-0123456789abcdef');
});

after(async () => {
  mock.close();
  await fs.rm(home, { recursive: true, force: true });
});

test('rejects keys that do not look like OpenAI keys', async () => {
  await assert.rejects(auth.setApiKey('hello'), /doesn’t look like/);
});

test('API key catalog drops non-chat models and flags legacy ones', async () => {
  const { mode, models } = await listModels();
  assert.equal(mode, 'apikey');
  const ids = models.map((m) => m.id);
  assert.ok(!ids.includes('text-embedding-3-small'));
  assert.ok(!ids.includes('dall-e-3'));
  assert.deepEqual(models.filter((m) => !m.legacy).map((m) => m.id), ['gpt-6.2']);
  assert.ok(models.find((m) => m.id === 'gpt-5.1').legacy, 'an older generation than the newest is legacy');
  assert.ok(models.find((m) => m.id === 'gpt-3.5-turbo').legacy);
  assert.ok(models.find((m) => m.id === 'davinci-002').legacy);
});

test('new models stream through the Responses API', async () => {
  assert.match(await collect('gpt-6.2'), /Hello from \*\*gpt-6\.2\*\*/);
});

test('older chat models stream through Chat Completions', async () => {
  assert.match(await collect('gpt-3.5-turbo'), /Hello from \*\*gpt-3\.5-turbo\*\*/);
  assert.match(await collect('gpt-4o'), /gpt-4o/);
});

test('completion-only models stream through the Completions API', async () => {
  assert.match(await collect('gpt-3.5-turbo-instruct'), /gpt-3\.5-turbo-instruct/);
  assert.match(await collect('davinci-002'), /davinci-002/);
});

test('an unknown model falls back to the endpoint the API error names', async () => {
  assert.match(await collect('ft:davinci-002:acme'), /ft:davinci-002:acme/);
});

test('API errors surface as readable messages', async () => {
  await assert.rejects(collect('gpt-6.2', 'hit the usage limit please'), /usage limit/);
});

test('ChatGPT plan credentials use the plan catalog and store:false streaming', async () => {
  await usePlanCredential();
  const { mode, models } = await listModels();
  assert.equal(mode, 'chatgpt');
  assert.deepEqual(models.map((m) => m.id), ['gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-4o']);
  assert.equal(models[0].name, 'GPT-6.2 Sol');
  assert.ok(models[2].legacy);
  // The mock rejects plan requests unless store is false and stream is true.
  assert.match(await collect('gpt-4o'), /Hello from \*\*gpt-4o\*\*/);
  await assert.rejects(collect('gpt-6.2-sol', 'usage limit'), /ChatGPT plan’s usage limit/);

  const session = await auth.session();
  assert.equal(session.mode, 'chatgpt');
  assert.match(session.user.avatar, /^https:\/\/s\.gravatar\.com\/avatar\/[0-9a-f]{32}\?/);
  await auth.setApiKey('sk-test-0123456789abcdef');
});

test('sign-in URL carries PKCE, dynamic registration, and the loopback redirect', async () => {
  const url = new URL(await auth.startChatGPTSignIn(1455));
  assert.equal(url.origin + url.pathname, 'https://auth.openai.com/api/accounts/authorize');
  const p = url.searchParams;
  assert.equal(p.get('client_id'), 'dynamic_agent_client');
  assert.equal(p.get('agent_name_hint'), 'ChatGPT Legacy');
  assert.match(p.get('ext_agent_host_id'), /^urn:uuid:[0-9a-f-]{36}$/);
  assert.equal(p.get('redirect_uri'), 'http://127.0.0.1:1455/auth/callback');
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('resource'), 'https://api.openai.com/v1');
  assert.ok(p.get('scope').split(' ').includes('chatgpt.tokens.use.direct'));
  await assert.rejects(auth.handleCallback(new URLSearchParams({ state: 'forged', code: 'x' })), /expired/);
  await assert.rejects(auth.handleCallback(new URLSearchParams({ state: p.get('state'), error: 'access_denied' })), /cancelled/);
});
