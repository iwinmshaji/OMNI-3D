import { env } from '../../config/env.js';
import type { AIProvider } from './AIProvider.js';
import { MeshyProvider } from './MeshyProvider.js';
import { TripoProvider } from './TripoProvider.js';

// Add new providers here and select them with AI_PROVIDER.
const providers: Record<string, () => AIProvider> = {
  meshy: () => new MeshyProvider(env.MESHY_API_KEY, env.MESHY_API_BASE),
  tripo: () => new TripoProvider(env.TRIPO_API_KEY, env.TRIPO_API_BASE, env.TRIPO_MODEL),
};

export const provider: AIProvider = providers[env.AI_PROVIDER]();
