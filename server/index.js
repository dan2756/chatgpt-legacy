#!/usr/bin/env node
// ChatGPT Legacy: the Nov 30, 2022 ChatGPT interface, served locally on 127.0.0.1.
// Credentials live only in this process and in ~/.chatgpt-legacy; the browser never sees them.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createApp } from './app.js';
import { localDeployment } from './local.js';
import { DATA_DIR } from './store.js';

const explicitPort = process.env.PORT ? Number(process.env.PORT) : null;
let port = explicitPort || 1455;
const handle = createApp(localDeployment(() => port));

const server = http.createServer((req, res) => {
  // Only answer to the loopback names, so DNS-rebinding pages can't reach the credentials.
  const host = req.headers.host;
  if (host === `localhost:${port}`) {
    res.writeHead(302, { Location: `http://127.0.0.1:${port}${req.url}` });
    return res.end();
  }
  if (host !== `127.0.0.1:${port}`) {
    res.writeHead(421);
    return res.end('Misdirected request');
  }
  return handle(req, res);
});

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && !explicitPort && port < 1465) {
    port += 1;
    server.listen(port, '127.0.0.1');
    return;
  }
  console.error(err.message);
  process.exit(1);
});

server.on('listening', () => {
  const url = `http://127.0.0.1:${port}`;
  console.log(`ChatGPT Legacy is running at ${url}`);
  console.log(`Credentials are stored in ${DATA_DIR}`);
  if (process.argv.includes('--open')) openBrowser(url);
});

server.listen(port, '127.0.0.1');
