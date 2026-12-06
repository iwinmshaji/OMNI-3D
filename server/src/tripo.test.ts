import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.TEMP_DIR = path.join(os.tmpdir(), `omni3d-tripo-test-${process.pid}`);
const { TripoProvider } = await import('./services/ai/TripoProvider.js');

// Minimal fake of Tripo's v3 API, following the documented request/response shapes.
function fakeTripo(opts: { balance?: boolean } = {}) {
  const calls: { method: string; url: string; body: string }[] = [];
  const tasks: Record<string, { status: string; progress: number; output?: object; polls: number }> = {};
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      calls.push({ method: req.method!, url: req.url!, body });
      const send = (status: number, json: object) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)); };
      if (req.headers.authorization !== 'Bearer good') return send(401, { code: 2, message: 'Invalid API key' });
      if (req.url === '/files') return send(200, { code: 0, data: { file_token: `file_${calls.length}` } });
      if (req.url!.startsWith('/generation/')) {
        if (opts.balance) return send(403, { code: 2010, status: 'error', message: 'Insufficient balance' });
        tasks.gen = { status: 'running', progress: 40, polls: 0 };
        return send(200, { code: 0, data: { task_id: 'gen' } });
      }
      if (req.url === '/models/convert') {
        const f = JSON.parse(body).format.toLowerCase();
        tasks[f] = { status: 'running', progress: 20, polls: 0 };
        return send(200, { code: 0, data: { task_id: f } });
      }
      const id = req.url!.replace('/tasks/', '');
      const t = tasks[id];
      if (!t) return send(404, { code: 2001, message: 'not found' });
      if (++t.polls > 1) Object.assign(t, { status: 'success', progress: 100, output: { model_url: `https://openapi.cdn.tripo3d.com/${id}.${id === 'gen' ? 'glb' : 'zip'}?auth_key=x` } });
      return send(200, { code: 0, data: { task_id: id, ...t } });
    });
  }).listen(0);
  const base = `http://localhost:${(server.address() as { port: number }).port}`;
  return { server, base, calls };
}

const img = (view: string) => ({ view, dataUri: `data:image/jpeg;base64,${Buffer.from('x').toString('base64')}` });

test('Tripo: multi-view upload → generation → conversion → all formats', async () => {
  const { server, base, calls } = fakeTripo();
  try {
    const p = new TripoProvider('good', base, 'v3.1-20260211');
    const s = { ...p.capabilities.defaults, formats: ['glb' as const, 'fbx' as const], textureResolution: '4k' as const };
    const { providerTaskId, kind } = await p.createTask([img('front'), img('left'), img('back')], s);
    assert.equal(kind, 'fbx');
    assert.equal(calls.filter((c) => c.url === '/files').length, 3);
    const gen = JSON.parse(calls.find((c) => c.url === '/generation/multiview-to-model')!.body);
    assert.deepEqual(gen.inputs.map((o: object) => Object.keys(o)[0]), ['front', 'left', 'back']);
    assert.equal(gen.model, 'v3.1-20260211');
    assert.equal(gen.texture_quality, 'detailed');

    let t = await p.getTask(providerTaskId, kind);
    assert.equal(t.status, 'IN_PROGRESS');
    assert.equal(t.progress, 40); // provider's number, untouched

    t = await p.getTask(providerTaskId, kind); // generation done → conversion starts
    assert.equal(t.status, 'IN_PROGRESS');
    assert.equal(t.converting, true);
    assert.match(t.modelUrls.glb!, /gen\.glb/);

    t = await p.getTask(providerTaskId, kind);
    assert.equal(t.status, 'SUCCEEDED');
    assert.match(t.modelUrls.fbx!, /fbx\.zip/);
    assert.equal(calls.filter((c) => c.url === '/models/convert').length, 1); // not started twice
  } finally { server.close(); }
});

test('Tripo: single image, GLB only, top view rejected for multi-view, errors mapped', async () => {
  const { server, base, calls } = fakeTripo();
  const broke = fakeTripo({ balance: true });
  try {
    const p = new TripoProvider('good', base, 'm');
    const r = await p.createTask([img('front')], { ...p.capabilities.defaults, texture: false });
    assert.equal(r.kind, '');
    const body = JSON.parse(calls.find((c) => c.url === '/generation/image-to-model')!.body);
    assert.match(body.input, /^file_/);
    assert.equal(body.pbr, false);
    assert.equal(body.texture_quality, undefined);

    await assert.rejects(p.createTask([img('front'), img('top')], p.capabilities.defaults), /front, back, left and right/);
    await assert.rejects(new TripoProvider('bad', base, 'm').createTask([img('front')], p.capabilities.defaults), (e: { code: string }) => e.code === 'PROVIDER_AUTH');
    await assert.rejects(new TripoProvider('good', broke.base, 'm').createTask([img('front')], p.capabilities.defaults), (e: { code: string }) => e.code === 'INSUFFICIENT_CREDITS');
  } finally { server.close(); broke.server.close(); }
});
