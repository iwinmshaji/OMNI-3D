export const ASSET_PROXY = '/asset-proxy';

/** Provider file hosts the proxy may fetch from (keep in sync with netlify/edge-functions/asset-proxy.ts). */
export const isAssetHost = (host: string) =>
  host === 'assets.meshy.ai' || host.endsWith('.tripo3d.com') || host.endsWith('.tripo3d.ai') ||
  host === 'trellis-community-trellis.hf.space';

/**
 * Rewrites a signed provider file URL to a same-origin path (/asset-proxy?u=...), so the viewer can load it
 * without CORS issues and `<a download>` works. Served by a Netlify Edge Function in production and by
 * Express locally. Unknown hosts are returned unchanged.
 */
export function toProxied(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && isAssetHost(u.hostname) ? `${ASSET_PROXY}?u=${encodeURIComponent(url)}` : url;
  } catch {
    return url;
  }
}
