// Streams signed AI-provider model files through the site's own origin (no CORS issues, no function size limit).
// Keep the host list in sync with server/src/utils/assets.ts.
const isAssetHost = (host: string) =>
  host === 'assets.meshy.ai' || host.endsWith('.tripo3d.com') || host.endsWith('.tripo3d.ai') ||
  host === 'trellis-community-trellis.hf.space';

export default async (req: Request) => {
  let target: URL;
  try { target = new URL(new URL(req.url).searchParams.get('u') ?? ''); } catch { return new Response('Bad URL', { status: 400 }); }
  if (target.protocol !== 'https:' || !isAssetHost(target.hostname)) return new Response('Forbidden', { status: 403 });

  const upstream = await fetch(target, { method: req.method === 'HEAD' ? 'HEAD' : 'GET' });
  const headers = new Headers({ 'Cache-Control': 'private, max-age=3600' });
  for (const h of ['content-type', 'content-length', 'content-disposition', 'last-modified', 'etag']) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(req.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers });
};

export const config = { path: '/asset-proxy' };
