import {
  type AIProvider, type GenerationSettings, type ProviderCapabilities, type ProviderTask,
  type ReferenceImage, ProviderError,
} from './AIProvider.js';
import { store } from '../store.js';
import { randomId } from '../../utils/ids.js';

const STEPS = { standard: 12, high: 25, ultra: 25 } as const;
const TEXTURE_PX = { '2k': 1024, '4k': 2048, '8k': 2048 } as const;
const SIMPLIFY = { low: 0.98, medium: 0.95, high: 0.9 } as const;

interface HfJob { fnIndex: number; eventId: string; modelUrl?: string; error?: string }

/**
 * Free provider: Microsoft TRELLIS on a public Hugging Face Space (ZeroGPU, daily quota).
 * The server uploads + preprocesses the images and queues the job with HF_TOKEN (quota is billed to that free
 * account). Gradio cancels a job when its listener disconnects, so the *browser* holds the event stream open
 * (CORS allows it) and reports the result back via reportResult(). providerTaskId is the Gradio session hash.
 */
export class HuggingFaceProvider implements AIProvider {
  readonly capabilities: ProviderCapabilities = {
    name: 'Hugging Face (TRELLIS)',
    maxImages: 4,
    geometryQuality: ['standard', 'high'],
    textureResolution: ['2k', '4k'],
    polygonDensity: ['low', 'medium', 'high'],
    pbr: false,
    formats: ['glb'],
    cancellableStatuses: ['PENDING', 'IN_PROGRESS'],
    defaults: { geometryQuality: 'standard', texture: true, textureResolution: '2k', pbr: false, polygonDensity: 'medium', formats: ['glb'] },
    labels: { '2k': '1024 px', '4k': '2048 px', high: 'High (slower)' },
    formatsNote: 'the free TRELLIS model outputs GLB only',
    textureToggle: false,
  };

  constructor(private space: string, private token: string) {}

  isConfigured() { return true; } // works without a token too, but only on the tiny shared anonymous quota

  private headers(json = false): Record<string, string> {
    return { ...(this.token && { Authorization: `Bearer ${this.token}` }), ...(json && { 'Content-Type': 'application/json' }) };
  }

  private async fetch(path: string, init: RequestInit = {}, timeoutMs = 20_000) {
    let res: Response;
    try {
      res = await fetch(`${this.space}/gradio_api${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new ProviderError('The free Hugging Face GPU space is not responding. It may be asleep or busy — try again in a minute.', 503, 'PROVIDER_UNAVAILABLE');
    }
    if (res.status === 401 || res.status === 403) throw new ProviderError('The Hugging Face token (HF_TOKEN) is invalid.', 502, 'PROVIDER_AUTH');
    if (!res.ok) throw new ProviderError(`The Hugging Face space returned an error (${res.status}).`, 502, 'PROVIDER_UNAVAILABLE');
    return res;
  }

  /** Function indexes are looked up by name each time, so a redeploy of the Space doesn't break us. */
  private async functions() {
    // '/gradio_api/../config' resolves to the Space's /config
    const cfg = await (await this.fetch('/../config')).json() as {
      dependencies: { api_name?: string; targets: [number | null, string][] }[];
      components: { id: number; props: { label?: string } }[];
    };
    const multiTab = cfg.components.find((c) => c.props.label === 'Multiple Images')?.id;
    const gen = cfg.dependencies.findIndex((d) => d.api_name === 'generate_and_extract_glb');
    const multi = cfg.dependencies.findIndex((d) => d.targets.some(([id, ev]) => id === multiTab && ev === 'select'));
    const start = cfg.dependencies.findIndex((d) => d.api_name === 'start_session');
    if (gen < 0 || start < 0) throw new ProviderError('The Hugging Face space changed its API — generation is unavailable.', 502, 'PROVIDER_BAD_RESPONSE');
    return { gen, multi, start };
  }

  private async upload(img: ReferenceImage) {
    const [, mime, b64] = /^data:([^;]+);base64,(.*)$/.exec(img.dataUri) ?? [];
    const fd = new FormData();
    fd.append('files', new Blob([Buffer.from(b64, 'base64')], { type: mime }), `${img.view}.${mime === 'image/png' ? 'png' : 'jpg'}`);
    const [path] = await (await this.fetch('/upload', { method: 'POST', body: fd, headers: this.headers() }, 60_000)).json() as string[];
    return { path, meta: { _type: 'gradio.FileData' } };
  }

  /** Background removal + centring (quick, CPU). Uses the one-shot /call API. */
  private async preprocess(file: object) {
    const { event_id } = await (await this.fetch('/call/preprocess_image', { method: 'POST', headers: this.headers(true), body: JSON.stringify({ data: [file] }) })).json() as { event_id: string };
    const text = await (await this.fetch(`/call/preprocess_image/${event_id}`, { headers: this.headers() }, 60_000)).text();
    const done = /event: complete\ndata: (.*)/.exec(text);
    if (!done) throw new ProviderError('Hugging Face could not prepare one of the images.', 502, 'PROVIDER_BAD_RESPONSE');
    const [out] = JSON.parse(done[1]) as { path: string }[];
    return { path: out.path, meta: { _type: 'gradio.FileData' } };
  }

  private join(session: string, fnIndex: number, data: unknown[]) {
    return this.fetch('/queue/join', {
      method: 'POST', headers: this.headers(true),
      body: JSON.stringify({ data, fn_index: fnIndex, session_hash: session, event_data: null, trigger_id: null }),
    }).then((r) => r.json() as Promise<{ event_id: string }>);
  }

  buildData(images: object[], s: GenerationSettings) {
    const multi = images.length > 1;
    return [
      multi ? null : images[0],
      multi ? images.map((image) => ({ image, caption: null })) : [],
      null, // gr.State — the Space takes it from the session (set by the tab switch)
      0, 7.5, STEPS[s.geometryQuality], 3.0, STEPS[s.geometryQuality], 'stochastic',
      SIMPLIFY[s.polygonDensity], TEXTURE_PX[s.textureResolution],
    ];
  }

  async createTask(images: ReferenceImage[], settings: GenerationSettings) {
    const fns = await this.functions();
    const files = await Promise.all(images.map(async (i) => this.preprocess(await this.upload(i))));
    const session = randomId();

    if (files.length > 1 && fns.multi < 0) throw new ProviderError('This Hugging Face space no longer supports multiple images — use one photo.', 400, 'PROVIDER_BAD_REQUEST');
    // What the Space's page does on load: create the session's work folder, and for several photos switch to the
    // "Multiple Images" tab. Both are instant; the stream closes by itself once they've run.
    await this.join(session, fns.start, []);
    if (files.length > 1) await this.join(session, fns.multi, []);
    await (await this.fetch(`/queue/data?session_hash=${session}`, { headers: this.headers() }, 15_000)).text();

    const { event_id } = await this.join(session, fns.gen, this.buildData(files, settings));
    await store.set<HfJob>(`hf_${session}`, { fnIndex: fns.gen, eventId: event_id });
    return { providerTaskId: session, kind: 'hf' };
  }

  async getTask(session: string): Promise<ProviderTask> {
    const job = await store.get<HfJob>(`hf_${session}`);
    const base: ProviderTask = {
      status: 'IN_PROGRESS', progress: null, queuePosition: null, startedAt: null, finishedAt: null,
      error: null, modelUrls: {}, textureUrls: [], thumbnailUrl: null,
    };
    if (!job) return { ...base, status: 'FAILED', error: 'This generation has expired.' };
    if (job.error) return { ...base, status: 'FAILED', error: job.error };
    if (job.modelUrl) return { ...base, status: 'SUCCEEDED', modelUrls: { glb: job.modelUrl } };
    return { ...base, clientStream: { url: `${this.space}/gradio_api/queue/data?session_hash=${session}` } };
  }

  async reportResult(session: string, result: { modelUrl?: string; error?: string }) {
    const job = await store.get<HfJob>(`hf_${session}`);
    if (!job || job.modelUrl || job.error) return; // unknown, or already settled
    const prefix = `${this.space}/gradio_api/file=`;
    if (result.modelUrl) {
      // only accept a file served by this Space, so a client can't inject an arbitrary URL
      const file = result.modelUrl.slice(prefix.length).split('?')[0];
      if (!result.modelUrl.startsWith(prefix) || !/\.glb$/i.test(file) || file.includes('..')) {
        throw new ProviderError('Invalid model URL.', 400, 'PROVIDER_BAD_REQUEST');
      }
      job.modelUrl = result.modelUrl;
    } else {
      const msg = (result.error ?? 'The free GPU service could not generate this model.').slice(0, 500);
      job.error = /ZeroGPU quota/i.test(msg)
        ? `The free Hugging Face GPU quota is used up for now. ${msg}`
        : msg;
    }
    await store.set(`hf_${session}`, job);
  }

  async cancelTask(session: string) {
    const job = await store.get<HfJob>(`hf_${session}`);
    if (!job || job.modelUrl || job.error) return;
    await this.fetch('/cancel', {
      method: 'POST', headers: this.headers(true),
      body: JSON.stringify({ session_hash: session, fn_index: job.fnIndex, event_id: job.eventId }),
    }).catch(() => {}); // the browser also closes its stream, which stops the job anyway
  }
}
