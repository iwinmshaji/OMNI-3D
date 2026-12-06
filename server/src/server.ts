import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { store } from './services/store.js';
import { provider } from './services/ai/index.js';

const app = createApp();

// After `npm start` builds the client, the API also serves it (one-port local production mode).
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// Remove expired uploads, task records and quota counters every 30 minutes.
setInterval(() => { store.sweep().catch(console.error); }, 30 * 60_000).unref();

app.listen(env.PORT, () => {
  console.log(`Omni3D API listening on http://localhost:${env.PORT}`);
  if (!provider.isConfigured()) console.warn(`⚠  No API key for AI_PROVIDER=${env.AI_PROVIDER} — set ${env.AI_PROVIDER.toUpperCase()}_API_KEY in server/.env (generation returns 503 until then)`);
  else console.log(`AI provider: ${provider.capabilities.name}`);
});
