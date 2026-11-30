// Sign in with ChatGPT (open-source "ChatGPT plan usage" flow) and API-key credentials.
// Flow reference: https://developers.openai.com/siwc/token-sharing-open-source/sign-in
import crypto from 'node:crypto';
import { readJson, writeJson, removeFile } from './store.js';

const AUTH_BASE = 'https://auth.openai.com';
const AUTHORIZE_URL = `${AUTH_BASE}/api/accounts/authorize`;
const TOKEN_URL = `${AUTH_BASE}/api/accounts/oauth/token`;
const DISCOVERY_URL = `${AUTH_BASE}/.well-known/openid-configuration`;
const RESOURCE = 'https://api.openai.com/v1';
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const REQUIRED_SCOPE = 'chatgpt.tokens.use.direct';
const APP_NAME = 'ChatGPT Legacy';
export const CALLBACK_PATH = '/auth/callback';
const PENDING_TTL_MS = 10 * 60 * 1000;
// Refresh errors that mean the grant is gone for good; anything else is treated as transient.
const TERMINAL_REFRESH_ERRORS = new Set(['invalid_grant', 'refresh_token_reused', 'invalid_client']);

const CONFIG_FILE = 'config.json';
const CREDS_FILE = 'credentials.json';

export class AuthError extends Error {
  constructor(message, { terminal = false, code } = {}) {
    super(message);
    this.terminal = terminal;
    this.code = code;
  }
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const pending = new Map();
let refreshInFlight = null;
let discoveryCache = null;

async function getConfig() {
  const config = (await readJson(CONFIG_FILE)) || {};
  if (!config.hostId) {
    config.hostId = `urn:uuid:${crypto.randomUUID()}`;
    await writeJson(CONFIG_FILE, config);
  }
  return config;
}

async function discovery() {
  if (discoveryCache) return discoveryCache;
  const res = await fetch(DISCOVERY_URL);
  if (!res.ok) throw new AuthError(`Could not load OpenID configuration (${res.status})`);
  discoveryCache = await res.json();
  return discoveryCache;
}

export function callbackUri(port) {
  return `http://127.0.0.1:${port}${CALLBACK_PATH}`;
}

export async function startChatGPTSignIn(port) {
  const config = await getConfig();
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(24));
  const nonce = b64url(crypto.randomBytes(24));
  const redirectUri = callbackUri(port);
  const registering = !config.clientId;
  const creds = await readJson(CREDS_FILE);

  const params = new URLSearchParams({
    client_id: registering ? 'dynamic_agent_client' : config.clientId,
    ext_agent_host_id: config.hostId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SCOPES,
    resource: RESOURCE,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  if (registering) params.set('agent_name_hint', APP_NAME);
  else if (creds?.mode === 'chatgpt' && creds.id_token) params.set('id_token_hint', creds.id_token);

  for (const [key, value] of pending) {
    if (Date.now() - value.createdAt > PENDING_TTL_MS) pending.delete(key);
  }
  pending.set(state, { verifier, nonce, redirectUri, registering, createdAt: Date.now() });
  return `${AUTHORIZE_URL}?${params}`;
}

function decodeJwt(token) {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) throw new AuthError('Malformed ID token');
  return {
    header: JSON.parse(Buffer.from(h, 'base64url').toString('utf8')),
    payload: JSON.parse(Buffer.from(p, 'base64url').toString('utf8')),
    signingInput: `${h}.${p}`,
    signature: Buffer.from(s, 'base64url'),
  };
}

async function verifyIdToken(idToken, { clientId, nonce }) {
  const jwt = decodeJwt(idToken);
  const disco = await discovery();
  const jwks = await (await fetch(disco.jwks_uri)).json();
  const jwk = jwks.keys?.find((k) => k.kid === jwt.header.kid) ?? (jwks.keys?.length === 1 ? jwks.keys[0] : null);
  if (!jwk) throw new AuthError('ID token signing key not found');

  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const alg = jwt.header.alg;
  const hash = { RS256: 'sha256', ES256: 'sha256', PS256: 'sha256', RS384: 'sha384', RS512: 'sha512' }[alg];
  if (!hash) throw new AuthError(`Unsupported ID token algorithm ${alg}`);
  const keyOpts = alg.startsWith('ES')
    ? { key, dsaEncoding: 'ieee-p1363' }
    : alg.startsWith('PS')
      ? { key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }
      : key;
  if (!crypto.verify(hash, Buffer.from(jwt.signingInput), keyOpts, jwt.signature)) {
    throw new AuthError('ID token signature is invalid');
  }

  const claims = jwt.payload;
  const issuers = new Set([disco.issuer, AUTH_BASE, `${AUTH_BASE}/`].filter(Boolean));
  if (!issuers.has(claims.iss)) throw new AuthError('ID token issuer mismatch');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(clientId)) throw new AuthError('ID token audience mismatch');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000) throw new AuthError('ID token expired');
  if (nonce && claims.nonce !== nonce) throw new AuthError('ID token nonce mismatch');
  return claims;
}

function userFromClaims(claims) {
  const profile = claims['https://api.openai.com/profile'] || {};
  return {
    sub: claims.sub,
    email: claims.email || profile.email || null,
    name: claims.name || profile.name || null,
    picture: claims.picture || null,
  };
}

async function tokenRequest(body) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(body),
  });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const code = json.error || `http_${res.status}`;
    throw new AuthError(json.error_description || code, { code, terminal: TERMINAL_REFRESH_ERRORS.has(code) });
  }
  return json;
}

function toMillis(value, fallback) {
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  if (typeof value === 'string') return Date.parse(value) || fallback;
  return fallback;
}

function credentialRecord(tokens, clientId, user) {
  const now = Date.now();
  return {
    mode: 'chatgpt',
    client_id: clientId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    id_token: tokens.id_token,
    scope: tokens.scope,
    expires_at: now + (tokens.expires_in ?? 3600) * 1000,
    earliest_refresh_at: toMillis(tokens.earliest_refresh_at, now),
    user,
  };
}

export async function handleCallback(query) {
  const state = query.get('state');
  const attempt = state && pending.get(state);
  if (!attempt) throw new AuthError('This sign-in link has expired. Please try again.');
  pending.delete(state);

  if (query.get('error')) {
    throw new AuthError(query.get('error') === 'access_denied' ? 'Sign in was cancelled.' : `Sign in failed: ${query.get('error')}`);
  }
  const code = query.get('code');
  if (!code) throw new AuthError('Sign in failed: no authorization code was returned.');

  const config = await getConfig();
  const clientId = query.get('client_id') || config.clientId;
  if (!clientId) throw new AuthError('Sign in failed: no client ID was issued.');

  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: attempt.verifier,
    redirect_uri: attempt.redirectUri,
    resource: RESOURCE,
  });

  const granted = (tokens.scope || query.get('scope') || '').split(/[\s+]+/);
  if (!granted.includes(REQUIRED_SCOPE)) {
    throw new AuthError('This ChatGPT account did not grant plan usage to ChatGPT Legacy.');
  }
  const claims = await verifyIdToken(tokens.id_token, { clientId, nonce: attempt.nonce });

  if (config.clientId !== clientId) await writeJson(CONFIG_FILE, { ...config, clientId });
  await writeJson(CREDS_FILE, credentialRecord(tokens, clientId, userFromClaims(claims)));
}

async function refresh(creds) {
  try {
    const tokens = await tokenRequest({
      grant_type: 'refresh_token',
      client_id: creds.client_id,
      refresh_token: creds.refresh_token,
      resource: RESOURCE,
    });
    const next = credentialRecord(
      { ...tokens, refresh_token: tokens.refresh_token || creds.refresh_token, id_token: tokens.id_token || creds.id_token },
      creds.client_id,
      creds.user,
    );
    await writeJson(CREDS_FILE, next);
    return next;
  } catch (err) {
    if (err.terminal) {
      await removeFile(CREDS_FILE);
      throw new AuthError('Your ChatGPT session has expired. Please log in again.', { terminal: true, code: err.code });
    }
    throw err;
  }
}

// Returns the credential to send to the API, refreshing ChatGPT tokens when needed.
// Refreshes are serialized because refresh tokens rotate.
export async function getCredential({ forceRefresh = false } = {}) {
  let creds = await readJson(CREDS_FILE);
  if (!creds) throw new AuthError('Not logged in.', { terminal: true });
  if (creds.mode === 'apikey') return { mode: 'apikey', token: creds.api_key };

  const stale = creds.expires_at - 5 * 60 * 1000 < Date.now();
  const allowed = Date.now() >= (creds.earliest_refresh_at || 0);
  if ((forceRefresh || stale) && allowed) {
    refreshInFlight ??= refresh(creds).finally(() => { refreshInFlight = null; });
    creds = await refreshInFlight;
  }
  return { mode: 'chatgpt', token: creds.access_token };
}

// Checks the key against the API and returns it trimmed.
export async function validateApiKey(apiKey) {
  const key = String(apiKey || '').trim();
  if (!/^sk-[\w-]{10,}$/.test(key)) throw new AuthError('That doesn’t look like an OpenAI API key.');
  const apiBase = process.env.CHATGPT_LEGACY_API_BASE || RESOURCE;
  const res = await fetch(`${apiBase}/models`, { headers: { Authorization: `Bearer ${key}` } });
  if (res.status === 401) throw new AuthError('Incorrect API key provided.');
  if (!res.ok) throw new AuthError(`Could not verify the API key (${res.status}).`);
  return key;
}

export async function setApiKey(apiKey) {
  await writeJson(CREDS_FILE, { mode: 'apikey', api_key: await validateApiKey(apiKey) });
}

export async function logout() {
  const creds = await readJson(CREDS_FILE);
  await removeFile(CREDS_FILE);
  if (creds?.mode !== 'chatgpt' || !creds.refresh_token) return;
  try {
    const { revocation_endpoint: endpoint } = await discovery();
    if (!endpoint) return;
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: creds.refresh_token, token_type_hint: 'refresh_token', client_id: creds.client_id }),
    });
  } catch {
    // Local sign-out already happened; revocation is best effort.
  }
}

export async function session() {
  const creds = await readJson(CREDS_FILE);
  if (!creds) return { authenticated: false };
  if (creds.mode === 'apikey') return { authenticated: true, mode: 'apikey', user: null };
  const user = creds.user || {};
  return { authenticated: true, mode: 'chatgpt', user: { ...user, avatar: avatarUrl(user) } };
}

// The Dec 2022 site showed the account picture, or Gravatar with Auth0's two-letter fallback.
function avatarUrl({ picture, email, name }) {
  if (picture) return picture;
  if (!email) return null;
  const hash = crypto.createHash('md5').update(email.trim().toLowerCase()).digest('hex');
  const initials = (name || email).replace(/[^a-z]/gi, '').slice(0, 2).toLowerCase() || 'cg';
  const fallback = encodeURIComponent(`https://cdn.auth0.com/avatars/${initials}.png`);
  return `https://s.gravatar.com/avatar/${hash}?s=480&r=pg&d=${fallback}`;
}
