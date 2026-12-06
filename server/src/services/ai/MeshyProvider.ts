import axios, { AxiosError, type AxiosInstance } from 'axios';
import {
  type AIProvider, type GenerationSettings, type ProviderCapabilities, type ProviderTask,
  type ReferenceImage, ProviderError, ALL_FORMATS,
} from './AIProvider.js';

const GEOMETRY = { standard: 'standard', high: '2k', ultra: '4k' } as const;
const POLYCOUNT = { low: 10_000, medium: 30_000, high: 100_000 } as const;

/**
 * Meshy adapter. Docs: https://docs.meshy.ai/en/api/image-to-3d and /multi-image-to-3d
 * Single image → POST /openapi/v1/image-to-3d, 2–4 images → POST /openapi/v1/multi-image-to-3d.
 */
export class MeshyProvider implements AIProvider {
  private http: AxiosInstance;

  readonly capabilities: ProviderCapabilities = {
    name: 'Meshy',
    maxImages: 4,
    geometryQuality: ['standard', 'high', 'ultra'],
    textureResolution: ['2k', '4k', '8k'],
    polygonDensity: ['low', 'medium', 'high'],
    pbr: true,
    formats: ALL_FORMATS,
    // Meshy has no cancel endpoint; DELETE refunds and stops a task only while it is still queued.
    cancellableStatuses: ['PENDING'],
    defaults: {
      geometryQuality: 'standard',
      texture: true,
      textureResolution: '2k',
      pbr: true,
      polygonDensity: 'medium',
      formats: ['glb', 'obj', 'fbx', 'stl'],
    },
  };

  constructor(private apiKey: string, baseURL: string) {
    this.http = axios.create({
      baseURL,
      timeout: 60_000,
      headers: { Authorization: `Bearer ${apiKey}` },
      maxBodyLength: 100 * 1024 * 1024,
    });
  }

  isConfigured() { return this.apiKey.length > 0; }

  buildBody(images: ReferenceImage[], s: GenerationSettings) {
    const formats = Array.from(new Set(['glb', ...s.formats])); // GLB is always needed for the viewer
    const body: Record<string, unknown> = {
      ai_model: 'latest',
      geometry_resolution: GEOMETRY[s.geometryQuality],
      should_remesh: true,
      topology: 'triangle',
      target_polycount: POLYCOUNT[s.polygonDensity],
      should_texture: s.texture,
      target_formats: formats,
    };
    if (s.texture) {
      body.texture_resolution = s.textureResolution;
      body.enable_pbr = s.pbr;
    }
    if (images.length === 1) body.image_url = images[0].dataUri;
    else body.image_urls = images.map((i) => i.dataUri); // images[0] is the front view
    return body;
  }

  private path(kind: string) {
    return kind === 'multi' ? '/openapi/v1/multi-image-to-3d' : '/openapi/v1/image-to-3d';
  }

  async createTask(images: ReferenceImage[], settings: GenerationSettings) {
    const kind = images.length > 1 ? 'multi' : 'single';
    try {
      const { data } = await this.http.post(this.path(kind), this.buildBody(images, settings));
      if (!data?.result) throw new ProviderError('Meshy did not return a task id.', 502, 'PROVIDER_BAD_RESPONSE');
      return { providerTaskId: String(data.result), kind };
    } catch (e) { throw mapError(e); }
  }

  async getTask(id: string, kind: string): Promise<ProviderTask> {
    try {
      const { data: t } = await this.http.get(`${this.path(kind)}/${encodeURIComponent(id)}`);
      const urls = (t.model_urls ?? {}) as Record<string, string>;
      return {
        status: t.status,
        progress: typeof t.progress === 'number' ? t.progress : null,
        queuePosition: t.status === 'PENDING' && typeof t.preceding_tasks === 'number' ? t.preceding_tasks : null,
        startedAt: t.started_at || null,
        finishedAt: t.finished_at || null,
        error: t.task_error?.message || null,
        modelUrls: pick(urls, ['glb', 'obj', 'fbx', 'stl', 'mtl']),
        textureUrls: Array.isArray(t.texture_urls) ? t.texture_urls : [],
        thumbnailUrl: t.thumbnail_url || null,
      };
    } catch (e) { throw mapError(e); }
  }

  async cancelTask(id: string, kind: string) {
    try { await this.http.delete(`${this.path(kind)}/${encodeURIComponent(id)}`); }
    catch (e) { throw mapError(e); }
  }
}

function pick(o: Record<string, string>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => typeof o[k] === 'string' && o[k]).map((k) => [k, o[k]]));
}

export function mapError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as AxiosError<{ message?: string }>;
  const status = err.response?.status;
  const msg = err.response?.data?.message;
  switch (status) {
    case 400: return new ProviderError(`The AI provider rejected the request: ${msg ?? 'invalid input'}`, 400, 'PROVIDER_BAD_REQUEST');
    case 401: return new ProviderError('The server\'s Meshy API key is missing or invalid.', 502, 'PROVIDER_AUTH');
    case 402: return new ProviderError('The AI provider account has insufficient credits or needs a paid plan.', 402, 'INSUFFICIENT_CREDITS');
    case 403: return new ProviderError('An image was blocked by the provider\'s content moderation.', 422, 'MODERATION_BLOCKED');
    case 404: return new ProviderError('The provider could not find this task (it may have expired).', 404, 'PROVIDER_NOT_FOUND');
    case 409: return new ProviderError('The task is already processing and can no longer be cancelled.', 409, 'NOT_CANCELLABLE');
    case 429: return new ProviderError('The AI provider is rate limiting requests. Please wait a minute and try again.', 429, 'PROVIDER_RATE_LIMITED');
  }
  if (err.code === 'ECONNABORTED') return new ProviderError('The AI provider timed out.', 504, 'PROVIDER_TIMEOUT');
  return new ProviderError('Could not reach the AI provider.', 502, 'PROVIDER_UNAVAILABLE');
}
