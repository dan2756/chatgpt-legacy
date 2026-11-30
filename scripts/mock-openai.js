#!/usr/bin/env node
// A stand-in for api.openai.com used in tests and UI work:
//   node scripts/mock-openai.js            (listens on 127.0.0.1:4010)
//   CHATGPT_LEGACY_API_BASE=http://127.0.0.1:4010/v1 npm run dev
// Any key starting with "sk-plan" gets the ChatGPT-plan style catalog ({models: [...]}).
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const API_MODELS = ['gpt-6.2', 'gpt-5.1', 'gpt-4.1', 'gpt-4o', 'gpt-4', 'gpt-3.5-turbo', 'gpt-3.5-turbo-instruct', 'davinci-002', 'text-embedding-3-small', 'dall-e-3'];
const PLAN_MODELS = [
  { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', visibility: 'list' },
  { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1 Sol', visibility: 'list' },
  { slug: 'gpt-4o', display_name: 'GPT-4o', visibility: 'list' },
  { slug: 'internal-eval', display_name: 'Hidden', visibility: 'hide' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function reply(model, prompt) {
  return `Hello from **${model}**! You said:\n\n> ${prompt}\n\nHere is some code:\n\n\`\`\`javascript\nconst answer = 42;\nconsole.log(\`The answer is \${answer}\`);\n\`\`\`\n\n1. First item\n2. Second item\n\nThat's all.`;
}

function chunks(text) {
  return text.match(/[\s\S]{1,6}/g);
}

async function readJson(req) {
  let body = '';
  for await (const c of req) body += c;
  return JSON.parse(body || '{}');
}

function error(res, status, message, code = null) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message, code, type: 'invalid_request_error' } }));
}

export function createMockServer({ delay = 25 } = {}) {
  return http.createServer(async (req, res) => {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer sk-')) return error(res, 401, 'Incorrect API key provided.', 'invalid_api_key');
    const plan = auth.startsWith('Bearer sk-plan');
    const url = new URL(req.url, 'http://x');

    if (req.method === 'GET' && url.pathname === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(plan
        ? { models: PLAN_MODELS }
        : { object: 'list', data: API_MODELS.map((id, i) => ({ id, object: 'model', created: 1_800_000_000 - i * 1000 })) }));
    }

    const body = await readJson(req);
    const sse = () => res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const send = (data) => res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);

    if (url.pathname === '/v1/responses') {
      if (/instruct|davinci/.test(body.model)) return error(res, 404, 'This is not a chat model and thus not supported in the v1/responses endpoint. Did you mean to use v1/completions?');
      if (plan && (body.store !== false || body.stream !== true)) return error(res, 400, 'store must be false and stream must be true');
      const last = body.input.at(-1).content;
      sse();
      if (/usage limit/i.test(last)) {
        send({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } });
        return res.end();
      }
      send({ type: 'response.created' });
      for (const delta of chunks(reply(body.model, last))) {
        send({ type: 'response.output_text.delta', delta });
        await sleep(delay);
      }
      send({ type: 'response.completed', response: { status: 'completed' } });
      return res.end();
    }

    if (url.pathname === '/v1/chat/completions') {
      if (/^gpt-[5-9]/.test(body.model)) return error(res, 400, 'This model is only supported in v1/responses and not in v1/chat/completions.');
      if (/instruct|davinci/.test(body.model)) return error(res, 404, 'This is not a chat model and thus not supported in the v1/chat/completions endpoint. Did you mean to use v1/completions?');
      sse();
      for (const content of chunks(reply(body.model, body.messages.at(-1).content))) {
        send({ choices: [{ delta: { content } }] });
        await sleep(delay);
      }
      send('[DONE]');
      return res.end();
    }

    if (url.pathname === '/v1/completions') {
      const last = body.prompt.split('\nUser: ').at(-1).replace(/\nChatGPT:$/, '');
      sse();
      for (const text of chunks(` ${reply(body.model, last)}`)) {
        send({ choices: [{ text }] });
        await sleep(delay);
      }
      send('[DONE]');
      return res.end();
    }

    error(res, 404, 'Not found');
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.MOCK_PORT || 4010);
  createMockServer().listen(port, '127.0.0.1', () => console.log(`Mock OpenAI API on http://127.0.0.1:${port}/v1`));
}
