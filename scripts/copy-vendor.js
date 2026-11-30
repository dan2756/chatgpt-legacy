// Build step for Vercel: copies the browser libraries into public/vendor so they are served as static files.
// (The local server serves them straight from node_modules.)
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR_FILES } from '../server/app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const [published, source] of Object.entries(VENDOR_FILES)) {
  const target = path.join(ROOT, 'public', published);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(path.join(ROOT, source), target);
  console.log(`copied ${source} -> public${published}`);
}
