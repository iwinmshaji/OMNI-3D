import type { RequestHandler } from 'express';
import { z } from 'zod';
import { processImage } from '../utils/images.js';
import { HttpError } from '../utils/httpError.js';
import { randomId } from '../utils/ids.js';
import { store } from '../services/store.js';

export const VIEWS = ['front', 'back', 'left', 'right', 'top'] as const;
export type View = (typeof VIEWS)[number];

export interface UploadRecord {
  sessionId: string;
  createdAt: number;
  images: { view: View; dataUri: string; width: number; height: number; bytes: number }[];
}

export const viewsSchema = z
  .array(z.enum(VIEWS))
  .min(1).max(4)
  .refine((v) => new Set(v).size === v.length, 'each view can only be used once')
  .refine((v) => v.length === 1 || v[0] === 'front', 'the first image must be the front view');

/** POST /api/upload — multipart: images[] (1–4 files) + views (JSON array, same order). */
export const upload: RequestHandler = async (req, res, next) => {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length < 1 || files.length > 4) throw new HttpError(400, 'IMAGE_COUNT', 'Upload between 1 and 4 images.');

    let rawViews: unknown;
    try { rawViews = JSON.parse(String(req.body.views ?? '[]')); }
    catch { throw new HttpError(400, 'VALIDATION_ERROR', 'views must be a JSON array.'); }
    const views = viewsSchema.parse(rawViews);
    if (views.length !== files.length) throw new HttpError(400, 'VALIDATION_ERROR', 'Each image needs exactly one view label.');

    const images = await Promise.all(files.map(async (f, i) => ({ view: views[i], ...(await processImage(f.buffer, f.originalname)) })));

    const uploadId = randomId();
    const record: UploadRecord = { sessionId: req.sessionId, createdAt: Date.now(), images };
    await store.set(`upload_${uploadId}`, record);

    res.status(201).json({
      uploadId,
      images: images.map(({ view, width, height, bytes }) => ({ view, width, height, bytes })),
    });
  } catch (e) { next(e); }
};
