import serverless from 'serverless-http';
import { connectLambda } from '@netlify/blobs';
import { createApp } from '../../server/src/app.js';

const app = createApp();
const handle = serverless(app, {
  request: (req: { url: string }) => {
    // /api/* is rewritten to this function; normalise either path form back to /api/*
    req.url = req.url.replace(/^\/\.netlify\/functions\/api/, '/api');
  },
});

export const handler = async (event: Parameters<typeof connectLambda>[0], context: unknown) => {
  connectLambda(event); // enables Netlify Blobs (temporary store) inside a Lambda-style function
  return handle(event as never, context as never);
};
