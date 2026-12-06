import { connectLambda } from '@netlify/blobs';
import { store } from '../../server/src/services/store.js';

// Scheduled hourly (see netlify.toml): deletes expired uploads, task records and quota counters.
export const handler = async (event: Parameters<typeof connectLambda>[0]) => {
  connectLambda(event);
  const removed = await store.sweep();
  return { statusCode: 200, body: JSON.stringify({ removed }) };
};
