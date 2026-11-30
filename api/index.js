// Vercel entry point. Static files under public/ are served by Vercel; every other path is
// rewritten here (see vercel.json). Visitors sign in with their own OpenAI API key.
import { createApp } from '../server/app.js';
import { hostedDeployment } from '../server/hosted.js';

let handle;

export default function handler(req, res) {
  handle ??= createApp(hostedDeployment());
  return handle(req, res);
}
