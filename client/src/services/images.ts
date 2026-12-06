export const ACCEPTED = { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'] };
export const MAX_RAW_MB = 25;
// Netlify functions accept request bodies up to ~6 MB, so references are optimised in the browser first.
const MAX_TOTAL_BYTES = 5.2 * 1024 * 1024;

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;

async function encode(file: File, maxSide: number): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  // WebP keeps transparency at a small size; browsers that can't encode WebP fall back to JPEG
  const webp = await toBlob('image/webp', 0.9);
  if (webp && webp.type === 'image/webp') return webp;
  return (await toBlob('image/jpeg', 0.9))!;
}

/** Downscales all references so the whole upload fits the request size limit. */
export async function prepareForUpload(files: File[]): Promise<Blob[]> {
  for (const side of [2048, 1600, 1280, 1024]) {
    const blobs = await Promise.all(files.map((f) => encode(f, side)));
    if (blobs.reduce((s, b) => s + b.size, 0) <= MAX_TOTAL_BYTES) return blobs;
  }
  throw new Error('These images are too large to upload even after optimisation. Try smaller photos.');
}
