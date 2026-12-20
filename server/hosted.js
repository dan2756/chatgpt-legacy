// The website setup (Vercel). There is no disk to keep credentials on, so the visitor's API key
// travels in an AES-256-GCM encrypted, HttpOnly cookie that only this server can read.
// Sign in with ChatGPT stays desktop-only: OpenAI allows its plan-usage flow only through a
// loopback callback on the user's own machine.
import crypto from 'node:crypto';
import { validateApiKey } from './auth.js';

const KEY_COOKIE = 'legacy_key';
const CSRF_COOKIE = 'legacy_csrf';
const KEY_MAX_AGE = 30 * 24 * 60 * 60;

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // A malformed value is treated as missing so one bad cookie cannot 502 the request.
    }
  }
  return out;
}

function appendCookie(res, cookie) {
  const existing = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(existing) ? existing : existing ? [existing] : []), cookie]);
}

function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function hostedDeployment(secret = process.env.SESSION_SECRET) {
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters');
  const key = crypto.createHash('sha256').update(secret).digest();

  const seal = (text) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
  };
  const open = (sealed) => {
    try {
      const raw = Buffer.from(sealed, 'base64url');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  };
  const apiKeyOf = (req) => {
    const sealed = parseCookies(req)[KEY_COOKIE];
    return sealed ? open(sealed) : null;
  };

  return {
    features: { chatgptSignIn: false, hosted: true },
    serveStatic: false,
    // Double-submit token: the page carries the cookie's value, and API calls must send it back as a header.
    csrfToken(req, res) {
      let token = parseCookies(req)[CSRF_COOKIE];
      if (!token) {
        token = crypto.randomBytes(24).toString('base64url');
        appendCookie(res, cookie(CSRF_COOKIE, token, KEY_MAX_AGE));
      }
      return token;
    },
    checkCsrf: (req) => sameString(req.headers['x-legacy-csrf'], parseCookies(req)[CSRF_COOKIE]),
    session: (req) => (apiKeyOf(req) ? { authenticated: true, mode: 'apikey', user: null } : { authenticated: false }),
    credentials: (req) => ({
      get: async () => {
        const apiKey = apiKeyOf(req);
        if (!apiKey) throw Object.assign(new Error('Not logged in.'), { terminal: true });
        return { mode: 'apikey', token: apiKey };
      },
    }),
    async saveApiKey(req, res, apiKey) {
      appendCookie(res, cookie(KEY_COOKIE, seal(await validateApiKey(apiKey)), KEY_MAX_AGE));
    },
    logout(req, res) {
      appendCookie(res, cookie(KEY_COOKIE, '', 0));
    },
  };
}
