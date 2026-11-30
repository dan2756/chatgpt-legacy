// The desktop setup: credentials in ~/.chatgpt-legacy, Sign in with ChatGPT through a loopback callback,
// and a per-process token that API calls must echo back.
import crypto from 'node:crypto';
import * as auth from './auth.js';

export function localDeployment(getPort) {
  const csrf = crypto.randomBytes(24).toString('base64url');
  return {
    features: { chatgptSignIn: true, hosted: false },
    serveStatic: true,
    csrfToken: () => csrf,
    checkCsrf: (req) => req.headers['x-legacy-csrf'] === csrf,
    session: () => auth.session(),
    credentials: () => ({ get: auth.getCredential }),
    saveApiKey: (req, res, apiKey) => auth.setApiKey(apiKey),
    logout: () => auth.logout(),
    startChatGPTSignIn: () => auth.startChatGPTSignIn(getPort()),
    handleCallback: (query) => auth.handleCallback(query),
  };
}
