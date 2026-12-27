// Local, owner-only storage for config and credentials.
// SIWC docs: keep tokens out of browser storage; write files atomically with 0600 permissions.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = process.env.CHATGPT_LEGACY_HOME || path.join(os.homedir(), '.chatgpt-legacy');

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
}

export async function readJson(name, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, name), 'utf8'));
  } catch (err) {
    // Missing or truncated files should look logged-out, not take down every page.
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return fallback;
    throw err;
  }
}

export async function writeJson(name, data) {
  await ensureDir();
  const target = path.join(DATA_DIR, name);
  const tmp = `${target}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await fs.rename(tmp, target);
  await fs.chmod(target, 0o600).catch(() => {});
}

export async function removeFile(name) {
  await fs.rm(path.join(DATA_DIR, name), { force: true });
}
