import express from 'express';
import cookieParser from 'cookie-parser';
import { Readable } from 'node:stream';
import { env } from './config/env.js';
import { session } from './middleware/session.js';
import { errorHandler } from './middleware/errors.js';
import { api } from './routes/api.js';
import { ASSET_PROXY, isAssetHost } from './utils/assets.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
    next();
  });
  if (env.CORS_ORIGIN) {
    app.use((req, res, next) => {
      res.set({ 'Access-Control-Allow-Origin': env.CORS_ORIGIN, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,DELETE' });
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', session, api);

  // Same-origin proxy for signed provider files (on Netlify: netlify/edge-functions/asset-proxy.ts).
  app.get(ASSET_PROXY, async (req, res, next) => {
    try {
      let target: URL;
      try { target = new URL(String(req.query.u)); } catch { return res.sendStatus(400); }
      if (target.protocol !== 'https:' || !isAssetHost(target.hostname)) return res.sendStatus(403); // not an open proxy
      const upstream = await fetch(target, { method: req.method === 'HEAD' ? 'HEAD' : 'GET' });
      res.status(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-disposition', 'last-modified', 'etag']) {
        const v = upstream.headers.get(h);
        if (v) res.set(h, v);
      }
      if (!upstream.body || req.method === 'HEAD') return res.end();
      Readable.fromWeb(upstream.body as never).pipe(res);
    } catch (e) { next(e); }
  });

  app.use(errorHandler);
  return app;
}
