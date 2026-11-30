// Model catalog and streaming inference for both credential modes.
// ChatGPT plan usage only supports POST /v1/responses with store:false and stream:true.
// API keys can also reach older models through /v1/chat/completions and /v1/completions.
import { getCredential, AuthError } from './auth.js';

const API = process.env.CHATGPT_LEGACY_API_BASE || 'https://api.openai.com/v1';
const PATHS = { responses: '/responses', chat: '/chat/completions', completions: '/completions' };
const GENERIC_ERROR = 'An error occurred. If this issue persists please contact us through our help center at help.openai.com.';
const NON_CHAT = /(embedding|tts|whisper|dall-e|moderation|image|realtime|audio|transcribe|search|computer-use|sora|diariz)/;

const FRIENDLY = {
  subscription_sharing_usage_limit_exceeded: 'You’ve reached your ChatGPT plan’s usage limit. Try again later.',
  subscription_sharing_usage_unavailable: 'ChatGPT plan usage is temporarily unavailable. Try again later.',
  subscription_sharing_user_not_eligible: 'This ChatGPT account isn’t eligible to use its plan in other apps.',
  subscription_sharing_route_not_supported: 'This request isn’t supported with ChatGPT plan usage.',
  rate_limit_exceeded: 'Too many requests in 1 hour. Try again later.',
};

const NOTES = {
  'gpt-3.5-turbo': 'Closest to the original Nov 2022 ChatGPT',
  'gpt-3.5-turbo-instruct': 'Successor to text-davinci-003',
  'davinci-002': 'GPT-3 base model, no chat tuning',
  'babbage-002': 'Small GPT-3 base model',
  'gpt-4': 'The March 2023 GPT-4',
};

export class ApiError extends Error {
  constructor(message, { status, code, terminal = false } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.terminal = terminal;
  }
}

// Where credentials come from: ~/.chatgpt-legacy locally, the session cookie when hosted.
const localCredentials = { get: getCredential };

async function apiFetch(credentials, path, init = {}, retryAuth = true) {
  const cred = await credentials.get();
  const res = await fetch(API + path, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${cred.token}` },
  });
  if (res.status === 401 && cred.mode === 'chatgpt' && retryAuth) {
    await credentials.get({ forceRefresh: true });
    return apiFetch(credentials, path, init, false);
  }
  return { res, cred };
}

async function apiError(res) {
  const text = await res.text().catch(() => '');
  let body = {};
  try { body = JSON.parse(text); } catch { /* plain-text error */ }
  const err = body.error || {};
  const code = err.code || err.type || null;
  if (res.status === 401) {
    return new ApiError('Your session has expired. Please log in again.', { status: 401, code, terminal: true });
  }
  const message = FRIENDLY[code] || err.message || body.detail || (res.status === 429 ? FRIENDLY.rate_limit_exceeded : GENERIC_ERROR);
  return new ApiError(message, { status: res.status, code });
}

const gptGeneration = (id) => Number(/^gpt-(\d+)/.exec(id)?.[1] ?? NaN);

// Pre-GPT-5 families are always legacy; otherwise anything older than the newest
// GPT generation in the catalog is, so ChatGPT plan catalogs get an older-models group too.
export function isLegacyModel(id, newestGeneration = 5) {
  const generation = gptGeneration(id);
  if (!Number.isNaN(generation)) return generation < Math.max(5, newestGeneration);
  return /^(o\d|chatgpt-4o|davinci|babbage|text-)/.test(id);
}

export async function listModels(credentials = localCredentials) {
  const { res, cred } = await apiFetch(credentials, '/models');
  if (!res.ok) throw await apiError(res);
  const body = await res.json();

  let models;
  if (Array.isArray(body.models)) {
    models = body.models
      .filter((m) => !m.visibility || m.visibility === 'list')
      .map((m) => ({ id: m.slug, name: m.display_name || m.slug }));
  } else {
    models = (body.data || [])
      .filter((m) => !NON_CHAT.test(m.id))
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .map((m) => ({ id: m.id, name: m.id }));
  }
  const newest = Math.max(0, ...models.map((m) => gptGeneration(m.id)).filter((g) => !Number.isNaN(g)));
  models = models.map((m) => ({ ...m, legacy: isLegacyModel(m.id, newest), note: NOTES[m.id] || null }));
  return { mode: cred.mode, models };
}

function endpointFor(mode, model) {
  if (mode === 'chatgpt') return 'responses';
  if (/-instruct($|-)|^(davinci|babbage)-002$/.test(model)) return 'completions';
  if (/^(gpt-3\.5|gpt-4($|-\d|-turbo|o|\.1)|chatgpt-4o)/.test(model)) return 'chat';
  return 'responses';
}

// When an API key hits the wrong endpoint for a model, the error names the right one.
function alternateEndpoint(kind, err) {
  if (![400, 404].includes(err.status)) return null;
  const m = err.message.toLowerCase();
  if (kind !== 'responses' && m.includes('v1/responses')) return 'responses';
  if (kind !== 'chat' && m.includes('v1/chat/completions')) return 'chat';
  if (kind !== 'completions' && (m.includes('v1/completions') || m.includes('not a chat model'))) return 'completions';
  return null;
}

export function legacyInstructions() {
  const today = new Date().toISOString().slice(0, 10);
  return `You are ChatGPT, a large language model trained by OpenAI. Answer as concisely as possible.\nKnowledge cutoff: 2021-09\nCurrent date: ${today}`;
}

function buildBody(kind, { model, messages, instructions }) {
  if (kind === 'responses') {
    return {
      model,
      input: messages.map(({ role, content }) => ({ role, content })),
      ...(instructions ? { instructions } : {}),
      store: false,
      stream: true,
    };
  }
  if (kind === 'chat') {
    return {
      model,
      messages: [...(instructions ? [{ role: 'system', content: instructions }] : []), ...messages],
      stream: true,
    };
  }
  const intro = instructions || 'The following is a conversation with ChatGPT, a large language model trained by OpenAI.';
  const transcript = messages.map((m) => `${m.role === 'user' ? 'User' : 'ChatGPT'}: ${m.content}`).join('\n');
  return { model, prompt: `${intro}\n\n${transcript}\nChatGPT:`, stop: ['\nUser:'], max_tokens: 1024, stream: true };
}

async function* sseData(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let match;
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      const chunk = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const data = chunk.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (data) yield data;
    }
  }
}

async function* parseStream(kind, res) {
  let finished = false;
  for await (const data of sseData(res)) {
    if (data === '[DONE]') { finished = true; break; }
    const ev = JSON.parse(data);
    if (ev.error) throw new ApiError(FRIENDLY[ev.error.code] || ev.error.message || GENERIC_ERROR, { code: ev.error.code });

    if (kind === 'responses') {
      if (ev.type === 'response.output_text.delta') yield ev.delta;
      else if (ev.type === 'response.completed') { finished = true; break; }
      else if (ev.type === 'response.failed') {
        const e = ev.response?.error || {};
        throw new ApiError(FRIENDLY[e.code] || e.message || GENERIC_ERROR, { code: e.code });
      } else if (ev.type === 'response.incomplete') {
        const reason = ev.response?.incomplete_details?.reason;
        throw new ApiError(`The response was cut off${reason ? ` (${reason.replace(/_/g, ' ')})` : ''}.`, { code: 'incomplete' });
      }
    } else {
      const choice = ev.choices?.[0];
      const text = kind === 'chat' ? choice?.delta?.content : choice?.text;
      if (text) yield text;
    }
  }
  if (!finished) throw new ApiError('The connection was interrupted before the response finished.', { code: 'interrupted' });
}

export async function* streamChat({ model, messages, persona, signal, credentials = localCredentials }) {
  const { mode } = await credentials.get();
  let kind = endpointFor(mode, model);
  const instructions = persona ? legacyInstructions() : undefined;
  for (let attempt = 0; ; attempt++) {
    const { res } = await apiFetch(credentials, PATHS[kind], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(buildBody(kind, { model, messages, instructions })),
      signal,
    });
    if (res.ok) {
      yield* parseStream(kind, res);
      return;
    }
    const err = await apiError(res);
    const alt = mode === 'apikey' && attempt === 0 ? alternateEndpoint(kind, err) : null;
    if (!alt) throw err;
    kind = alt;
  }
}

export { AuthError };
