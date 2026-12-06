import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

process.env.TEMP_DIR = path.join(os.tmpdir(), `omni3d-test-${process.pid}`);
process.env.MESHY_API_KEY = 'test-key-not-used';

const { createApp } = await import('./app.js');
const { MeshyProvider } = await import('./services/ai/MeshyProvider.js');
const { viewsSchema } = await import('./controllers/upload.controller.js');
const { toProxied } = await import('./utils/assets.js');

test('views: first image must be front, no duplicates', () => {
  assert.ok(viewsSchema.safeParse(['back']).success); // single image may be any view
  assert.ok(viewsSchema.safeParse(['front', 'left', 'right', 'back']).success);
  assert.equal(viewsSchema.safeParse(['left', 'front']).success, false);
  assert.equal(viewsSchema.safeParse(['front', 'front']).success, false);
});

test('Meshy body: single vs multi, GLB always requested, texture options only when textured', () => {
  const p = new MeshyProvider('k', 'https://api.meshy.ai');
  const s = { ...p.capabilities.defaults, formats: ['stl' as const], texture: false };
  const one = p.buildBody([{ view: 'front', dataUri: 'data:a' }], s);
  assert.equal(one.image_url, 'data:a');
  assert.deepEqual(one.target_formats, ['glb', 'stl']);
  assert.equal(one.texture_resolution, undefined);
  const multi = p.buildBody([{ view: 'front', dataUri: 'a' }, { view: 'back', dataUri: 'b' }], { ...s, texture: true, geometryQuality: 'ultra' });
  assert.deepEqual(multi.image_urls, ['a', 'b']);
  assert.equal(multi.geometry_resolution, '4k');
  assert.equal(multi.texture_resolution, '2k');
});

test('asset urls are rewritten to the same-origin proxy', () => {
  const meshy = 'https://assets.meshy.ai/output/x.glb?Expires=1&Sig=2';
  assert.equal(toProxied(meshy), `/asset-proxy?u=${encodeURIComponent(meshy)}`);
  assert.match(toProxied('https://openapi.cdn.tripo3d.com/a.glb?auth_key=k'), /^\/asset-proxy\?u=/);
  assert.equal(toProxied('https://evil.tripo3d.com.attacker.io/a.glb'), 'https://evil.tripo3d.com.attacker.io/a.glb');
  assert.equal(toProxied('https://example.com/x.glb'), 'https://example.com/x.glb');
});

test('upload validates images and another session cannot use the upload', async () => {
  const server = createApp().listen(0);
  const base = `http://localhost:${(server.address() as { port: number }).port}`;
  try {
    const png = await sharp({ create: { width: 128, height: 128, channels: 3, background: '#c81e3a' } }).png().toBuffer();

    const fd = new FormData();
    fd.append('images', new Blob([png], { type: 'image/png' }), 'a.png');
    fd.append('views', JSON.stringify(['front']));
    const up = await fetch(`${base}/api/upload`, { method: 'POST', body: fd });
    assert.equal(up.status, 201);
    const cookie = up.headers.get('set-cookie')!;
    assert.match(cookie, /omni_sid=[a-f0-9]{64}; .*HttpOnly/);
    const { uploadId } = await up.json();

    const bad = new FormData();
    bad.append('images', new Blob([Buffer.from('not an image')], { type: 'image/png' }), 'b.png');
    bad.append('views', JSON.stringify(['front']));
    const badRes = await fetch(`${base}/api/upload`, { method: 'POST', body: bad });
    assert.equal(badRes.status, 400);

    // different (new) session → upload is invisible
    const steal = await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uploadId }) });
    assert.equal(steal.status, 404);

    const foreignTask = await fetch(`${base}/api/generate/${'a'.repeat(32)}/status`, { headers: { cookie: cookie.split(';')[0] } });
    assert.equal(foreignTask.status, 404);
  } finally {
    server.close();
  }
});
