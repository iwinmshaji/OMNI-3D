import type { Request, RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { provider } from '../services/ai/index.js';
import { ProviderError, type ModelFormat, type ProviderTask, type TaskStatus } from '../services/ai/AIProvider.js';
import { store } from '../services/store.js';
import { HttpError } from '../utils/httpError.js';
import { isId, randomId } from '../utils/ids.js';
import { toProxied } from '../utils/assets.js';
import { clientIp } from '../utils/clientIp.js';
import { env } from '../config/env.js';
import type { UploadRecord } from './upload.controller.js';

interface TaskRecord {
  sessionId: string;
  providerTaskId: string;
  kind: string;
  createdAt: number;
  imageCount: number;
}

const caps = provider.capabilities;
const settingsSchema = z.object({
  geometryQuality: z.enum(caps.geometryQuality as [string, ...string[]]),
  texture: z.boolean(),
  textureResolution: z.enum(caps.textureResolution as [string, ...string[]]),
  pbr: z.boolean(),
  polygonDensity: z.enum(caps.polygonDensity as [string, ...string[]]),
  formats: z.array(z.enum(caps.formats as [string, ...string[]])).min(1),
}).partial();

const generateSchema = z.object({
  uploadId: z.string().refine(isId, 'invalid uploadId'),
  settings: settingsSchema.default({}),
});

/** Loads a task and enforces that it belongs to the caller's anonymous session (404 otherwise, so ids can't be probed). */
async function ownedTask(req: Request) {
  const { taskId } = req.params;
  if (!isId(taskId)) throw new HttpError(404, 'NOT_FOUND', 'Generation not found.');
  const rec = await store.get<TaskRecord>(`task_${taskId}`);
  if (!rec || rec.sessionId !== req.sessionId) throw new HttpError(404, 'NOT_FOUND', 'Generation not found or expired.');
  return { taskId, rec };
}

function assertConfigured() {
  if (!provider.isConfigured()) {
    throw new HttpError(503, 'PROVIDER_NOT_CONFIGURED', 'The server has no AI provider API key configured. Set MESHY_API_KEY or TRIPO_API_KEY (matching AI_PROVIDER) in server/.env.');
  }
}

const today = () => new Date().toISOString().slice(0, 10);
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);

async function consumeQuota(req: Request) {
  const limit = env.MAX_GENERATIONS_PER_SESSION_PER_DAY;
  if (limit === 0) return;
  // session limit + a looser per-IP limit, so clearing cookies doesn't reset it
  const keys: [string, number][] = [
    [`quota_s_${req.sessionId.slice(0, 32)}_${today()}`, limit],
    [`quota_ip_${hash(clientIp(req))}_${today()}`, limit * 3],
  ];
  const counts = await Promise.all(keys.map(([k]) => store.get<number>(k)));
  keys.forEach(([, max], i) => {
    if ((counts[i] ?? 0) >= max) {
      throw new HttpError(429, 'GENERATION_LIMIT', `Daily generation limit reached (${limit} per day). Please try again tomorrow.`);
    }
  });
  await Promise.all(keys.map(([k], i) => store.set(k, (counts[i] ?? 0) + 1)));
}

export function stageFor(status: TaskStatus) {
  return ({ PENDING: 'queued', IN_PROGRESS: 'generating', SUCCEEDED: 'ready', FAILED: 'failed', CANCELED: 'cancelled' } as const)[status];
}

export const getConfig: RequestHandler = (_req, res) => {
  res.json({ provider: caps, configured: provider.isConfigured(), maxFileSizeMb: env.MAX_FILE_SIZE_MB });
};

/** POST /api/generate */
export const generate: RequestHandler = async (req, res, next) => {
  try {
    assertConfigured();
    const { uploadId, settings } = generateSchema.parse(req.body);
    const upload = await store.get<UploadRecord>(`upload_${uploadId}`);
    if (!upload || upload.sessionId !== req.sessionId) throw new HttpError(404, 'UPLOAD_NOT_FOUND', 'Upload not found or expired. Please upload your images again.');

    await consumeQuota(req);
    const merged = { ...caps.defaults, ...settings } as typeof caps.defaults;
    const { providerTaskId, kind } = await provider.createTask(upload.images, merged);

    const taskId = randomId();
    await store.set<TaskRecord>(`task_${taskId}`, {
      sessionId: req.sessionId, providerTaskId, kind, createdAt: Date.now(), imageCount: upload.images.length,
    });
    await store.del(`upload_${uploadId}`); // references are no longer needed once the provider has them

    res.status(202).json({ taskId, mode: kind });
  } catch (e) { next(e); }
};

/** GET /api/generate/:taskId/status */
export const status: RequestHandler = async (req, res, next) => {
  try {
    const { rec } = await ownedTask(req);
    const t = await provider.getTask(rec.providerTaskId, rec.kind);
    res.set('Cache-Control', 'no-store').json({
      status: t.status,
      stage: t.converting ? 'converting' : stageFor(t.status),
      progress: t.progress,
      queuePosition: t.queuePosition,
      startedAt: t.startedAt,
      error: t.error,
      cancellable: caps.cancellableStatuses.includes(t.status),
      mode: rec.kind,
      clientStream: t.clientStream ?? null,
    });
  } catch (e) { next(e); }
};

function files(t: ProviderTask, taskId: string) {
  const formats = (['glb', 'obj', 'fbx', 'stl'] as ModelFormat[]).filter((f) => t.modelUrls[f]);
  return formats.map((format) => ({
    format,
    downloadUrl: `/api/generate/${taskId}/download/${format}`,
    assetUrl: toProxied(t.modelUrls[format]!),
    // real extension of the provider file (a converted OBJ/FBX may arrive as .zip)
    ext: new URL(t.modelUrls[format]!).pathname.split('.').pop()?.toLowerCase() || format,
    // OBJ needs its material file and textures to open textured in Blender — the client bundles these into a .zip
    ...(format === 'obj' && {
      bundle: [
        ...(t.modelUrls.mtl ? [{ name: 'model.mtl', url: toProxied(t.modelUrls.mtl) }] : []),
        ...t.textureUrls.flatMap((set, i) => Object.entries(set).map(([map, url]) => ({ name: `texture_${i}_${map}.png`, map, url: toProxied(url) }))),
      ],
    }),
  }));
}

/** POST /api/generate/:taskId/complete — the browser reports a finished clientStream job (free Hugging Face provider). */
export const complete: RequestHandler = async (req, res, next) => {
  try {
    const { rec } = await ownedTask(req);
    if (!provider.reportResult) throw new HttpError(404, 'NOT_SUPPORTED', 'This provider reports results itself.');
    const body = z.object({ modelUrl: z.string().url().optional(), error: z.string().max(2000).optional() })
      .refine((b) => !!b.modelUrl !== !!b.error, 'send either modelUrl or error').parse(req.body);
    await provider.reportResult(rec.providerTaskId, body);
    res.json({ ok: true });
  } catch (e) { next(e); }
};

/** GET /api/generate/:taskId/result */
export const result: RequestHandler = async (req, res, next) => {
  try {
    const { taskId, rec } = await ownedTask(req);
    const t = await provider.getTask(rec.providerTaskId, rec.kind);
    if (t.status !== 'SUCCEEDED') throw new HttpError(409, 'NOT_READY', `The model is not ready yet (status: ${t.status}).`);
    if (!t.modelUrls.glb) throw new HttpError(502, 'NO_MODEL', 'The provider finished but returned no GLB model.');
    res.set('Cache-Control', 'no-store').json({
      taskId,
      modelUrl: toProxied(t.modelUrls.glb),
      thumbnailUrl: t.thumbnailUrl ? toProxied(t.thumbnailUrl) : null,
      files: files(t, taskId),
    });
  } catch (e) { next(e); }
};

/** GET /api/generate/:taskId/download/:format — ownership check, then redirect to the signed provider file. */
export const download: RequestHandler = async (req, res, next) => {
  try {
    const format = z.enum(['glb', 'obj', 'fbx', 'stl', 'mtl']).parse(req.params.format);
    const { rec } = await ownedTask(req);
    const t = await provider.getTask(rec.providerTaskId, rec.kind);
    const url = t.status === 'SUCCEEDED' ? t.modelUrls[format] : undefined;
    if (!url) throw new HttpError(404, 'FORMAT_UNAVAILABLE', `${format.toUpperCase()} was not generated for this model.`);
    res.set('Cache-Control', 'no-store').redirect(302, toProxied(url));
  } catch (e) { next(e); }
};

/** DELETE /api/generate/:taskId — cancels a queued task, or discards a finished one. */
export const remove: RequestHandler = async (req, res, next) => {
  try {
    const { taskId, rec } = await ownedTask(req);
    const t = await provider.getTask(rec.providerTaskId, rec.kind).catch(() => null);
    const finished = t && ['SUCCEEDED', 'FAILED', 'CANCELED'].includes(t.status) && !t.converting;
    if (t && !finished && !caps.cancellableStatuses.includes(t.status)) {
      throw new HttpError(409, 'NOT_CANCELLABLE', `${caps.name} can't cancel this model at this stage. It will finish on its own.`);
    }
    try { await provider.cancelTask(rec.providerTaskId, rec.kind); }
    catch (e) { if (!(e instanceof ProviderError && e.status === 404)) throw e; }
    await store.del(`task_${taskId}`);
    res.json({ deleted: true, wasCancelled: t?.status === 'PENDING' });
  } catch (e) { next(e); }
};
