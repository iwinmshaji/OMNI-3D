import axios, { AxiosError, type AxiosInstance } from 'axios';
import {
  type AIProvider, type GenerationSettings, type ModelFormat, type ProviderCapabilities, type ProviderTask,
  type ReferenceImage, type TaskStatus, ProviderError,
} from './AIProvider.js';
import { store } from '../store.js';

const GEOMETRY = { standard: 'standard', high: 'detailed', ultra: 'detailed' } as const;
const TEXTURE = { '2k': 'standard', '4k': 'detailed', '8k': 'extreme' } as const;
const FACES = { low: 10_000, medium: 30_000, high: 100_000 } as const;
const STATUS: Record<string, TaskStatus> = {
  queued: 'PENDING', running: 'IN_PROGRESS', success: 'SUCCEEDED',
  failed: 'FAILED', banned: 'FAILED', expired: 'FAILED', cancelled: 'CANCELED',
};
const MULTIVIEW_KEYS = new Set(['front', 'left', 'back', 'right']);

type Conversions = Partial<Record<ModelFormat, string>>; // format → convert task id, or 'failed'

/**
 * Tripo3D v3 adapter. Docs: https://developers.tripo3d.com/en/docs/introduction
 * Images → POST /files (file_token) → image-to-model or multiview-to-model. Generation yields a GLB;
 * OBJ/FBX/STL are produced afterwards with POST /models/convert (each conversion uses credits).
 * `kind` carries the extra formats requested, e.g. "fbx,stl".
 */
export class TripoProvider implements AIProvider {
  private http: AxiosInstance;

  readonly capabilities: ProviderCapabilities = {
    name: 'Tripo',
    maxImages: 4,
    geometryQuality: ['standard', 'high'],
    textureResolution: ['2k', '4k', '8k'],
    polygonDensity: ['low', 'medium', 'high'],
    pbr: true,
    formats: ['glb', 'obj', 'fbx', 'stl'],
    cancellableStatuses: [], // Tripo's API has no cancel endpoint
    defaults: {
      geometryQuality: 'standard',
      texture: true,
      textureResolution: '2k',
      pbr: true,
      polygonDensity: 'medium',
      formats: ['glb'],
    },
    labels: { '2k': 'Standard', '4k': 'Detailed', '8k': 'Extreme (8K)', high: 'Detailed' },
    formatsNote: 'OBJ, FBX and STL are converted by Tripo after generation and use extra credits',
  };

  constructor(private apiKey: string, baseURL: string, private model: string) {
    this.http = axios.create({ baseURL, timeout: 60_000, headers: { Authorization: `Bearer ${apiKey}` } });
  }

  isConfigured() { return this.apiKey.length > 0; }

  private async call<T>(fn: () => Promise<{ data: { code: number; data: T; message?: string } }>): Promise<T> {
    try {
      const { data } = await fn();
      if (data.code !== 0) throw tripoError(200, data.code, data.message);
      return data.data;
    } catch (e) { throw mapTripoError(e); }
  }

  private async upload(img: ReferenceImage) {
    const [, mime, b64] = /^data:([^;]+);base64,(.*)$/.exec(img.dataUri) ?? [];
    if (!b64) throw new ProviderError('Invalid image data.', 400, 'PROVIDER_BAD_REQUEST');
    const fd = new FormData();
    fd.append('file', new Blob([Buffer.from(b64, 'base64')], { type: mime }), `${img.view}.${mime === 'image/png' ? 'png' : 'jpg'}`);
    const { file_token } = await this.call<{ file_token: string }>(() => this.http.post('/files', fd));
    return file_token;
  }

  buildOptions(s: GenerationSettings) {
    return {
      model: this.model,
      texture: s.texture,
      pbr: s.texture && s.pbr,
      ...(s.texture && { texture_quality: TEXTURE[s.textureResolution] }),
      geometry_quality: GEOMETRY[s.geometryQuality],
      face_limit: FACES[s.polygonDensity],
    };
  }

  async createTask(images: ReferenceImage[], settings: GenerationSettings) {
    if (images.length > 1 && images.some((i) => !MULTIVIEW_KEYS.has(i.view))) {
      throw new ProviderError('Tripo multi-view uses front, back, left and right only — remove or relabel the top view.', 400, 'PROVIDER_BAD_REQUEST');
    }
    const tokens = await Promise.all(images.map((i) => this.upload(i)));
    const body = images.length === 1
      ? { input: tokens[0], ...this.buildOptions(settings) }
      : { inputs: images.map((img, i) => ({ [img.view]: tokens[i] })), ...this.buildOptions(settings) };
    const path = images.length === 1 ? '/generation/image-to-model' : '/generation/multiview-to-model';
    const { task_id } = await this.call<{ task_id: string }>(() => this.http.post(path, body));
    const extra = settings.formats.filter((f) => f !== 'glb');
    return { providerTaskId: task_id, kind: extra.join(',') };
  }

  private task(id: string) {
    return this.call<TripoTask>(() => this.http.get(`/tasks/${encodeURIComponent(id)}`));
  }

  async getTask(id: string, kind: string): Promise<ProviderTask> {
    const t = await this.task(id);
    const base: ProviderTask = {
      status: STATUS[t.status] ?? 'IN_PROGRESS',
      progress: typeof t.progress === 'number' ? t.progress : null,
      queuePosition: null,
      startedAt: null,
      finishedAt: null,
      error: t.error_message ?? (t.status === 'banned' ? 'The image was rejected by Tripo’s content policy.' : t.status === 'expired' ? 'The task expired at Tripo.' : null),
      modelUrls: {},
      textureUrls: [],
      thumbnailUrl: t.output?.rendered_image_url ?? null,
    };
    if (base.status !== 'SUCCEEDED') return base;

    const glb = modelUrl(t);
    if (!glb) return { ...base, status: 'FAILED', error: t.files_expired ? 'Tripo has deleted these files (kept 7 days).' : 'Tripo returned no model file.' };
    base.modelUrls.glb = glb;

    const wanted = kind.split(',').filter(Boolean) as ModelFormat[];
    if (!wanted.length) return base;

    // shortcut: two simultaneous polls could each start a conversion; acceptable for one-tab polling, add a lock for heavy use
    const key = `tripoconv_${id}`;
    const conv = (await store.get<Conversions>(key)) ?? {};
    const missing = wanted.filter((f) => !conv[f]);
    if (missing.length) {
      await Promise.all(missing.map(async (f) => {
        try {
          conv[f] = (await this.call<{ task_id: string }>(() => this.http.post('/models/convert', { input: id, format: f.toUpperCase() }))).task_id;
        } catch (e) {
          console.warn(`Tripo ${f} conversion could not start:`, (e as Error).message);
          conv[f] = 'failed'; // only formats that were really produced are offered
        }
      }));
      await store.set(key, conv);
    }

    const results = await Promise.all(wanted.map(async (f) => {
      if (conv[f] === 'failed') return { f, done: true };
      try {
        const c = await this.task(conv[f]!);
        const url = c.status === 'success' ? modelUrl(c) : undefined;
        if (url) base.modelUrls[f] = url;
        return { f, done: !['queued', 'running'].includes(c.status), progress: c.progress ?? 0 };
      } catch {
        return { f, done: false, progress: 0 }; // transient — check again on the next poll
      }
    }));
    const pending = results.filter((r) => !r.done);
    if (!pending.length) return base;
    return { ...base, status: 'IN_PROGRESS', converting: true, progress: Math.min(...pending.map((r) => r.progress ?? 0)) };
  }

  async cancelTask() {
    // Nothing to call: Tripo can't cancel. Discarding a finished task only removes Omni3D's record.
  }
}

interface TripoTask {
  status: string;
  progress?: number;
  error_message?: string;
  files_expired?: boolean;
  output?: Record<string, string | undefined>;
}

/** v3 returns output.model_url; older responses used pbr_model / model / base_model. */
function modelUrl(t: TripoTask) {
  const o = t.output ?? {};
  return o.model_url ?? o.pbr_model_url ?? o.pbr_model ?? o.model ?? o.base_model_url ?? o.base_model;
}

function tripoError(http: number, code?: number, message?: string): ProviderError {
  if (code === 2010 || http === 402) return new ProviderError('Your Tripo account has run out of API credits.', 402, 'INSUFFICIENT_CREDITS');
  if (http === 401 || code === 2 || code === 1002) return new ProviderError('The server\'s Tripo API key is missing or invalid.', 502, 'PROVIDER_AUTH');
  if (http === 429) return new ProviderError('Tripo is rate limiting requests. Please wait a minute and try again.', 429, 'PROVIDER_RATE_LIMITED');
  if (http === 404) return new ProviderError('Tripo could not find this task (it may have expired).', 404, 'PROVIDER_NOT_FOUND');
  if (http === 400 || http === 403 || http === 200) return new ProviderError(`Tripo rejected the request: ${message ?? `error ${code}`}`, 400, 'PROVIDER_BAD_REQUEST');
  return new ProviderError('Could not reach Tripo.', 502, 'PROVIDER_UNAVAILABLE');
}

function mapTripoError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as AxiosError<{ code?: number; message?: string }>;
  if (err.code === 'ECONNABORTED') return new ProviderError('Tripo timed out.', 504, 'PROVIDER_TIMEOUT');
  return tripoError(err.response?.status ?? 0, err.response?.data?.code, err.response?.data?.message);
}
