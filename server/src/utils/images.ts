import sharp from 'sharp';
import { HttpError } from './httpError.js';

const ALLOWED = new Set(['jpeg', 'png', 'webp']);
const MAX_SIDE = 2048;

export interface ProcessedImage { dataUri: string; width: number; height: number; bytes: number }

/** Verifies the real file content (not just the extension), fixes orientation, strips metadata and downsizes. */
export async function processImage(buf: Buffer, name: string): Promise<ProcessedImage> {
  let meta: sharp.Metadata;
  try { meta = await sharp(buf).metadata(); }
  catch { throw new HttpError(400, 'INVALID_IMAGE', `"${name}" is not a readable image.`); }

  if (!meta.format || !ALLOWED.has(meta.format)) {
    throw new HttpError(400, 'UNSUPPORTED_TYPE', `"${name}" must be a JPG, PNG or WebP image.`);
  }
  if ((meta.width ?? 0) < 64 || (meta.height ?? 0) < 64) {
    throw new HttpError(400, 'IMAGE_TOO_SMALL', `"${name}" is too small — use at least 64×64 pixels (512+ recommended).`);
  }

  const pipeline = sharp(buf).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true });
  // keep transparency (clean cut-outs help reconstruction); otherwise JPEG keeps the payload small
  const { data, info } = meta.hasAlpha
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
    : await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true });

  const mime = info.format === 'png' ? 'image/png' : 'image/jpeg';
  return { dataUri: `data:${mime};base64,${data.toString('base64')}`, width: info.width, height: info.height, bytes: data.length };
}
