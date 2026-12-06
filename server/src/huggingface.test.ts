import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

process.env.TEMP_DIR = path.join(os.tmpdir(), `omni3d-hf-test-${process.pid}`);
const { HuggingFaceProvider } = await import('./services/ai/HuggingFaceProvider.js');
const { store } = await import('./services/store.js');

const SPACE = 'https://trellis-community-trellis.hf.space';
const p = new HuggingFaceProvider(SPACE, '');

test('HF: request data for single vs multi-view', () => {
  const single = p.buildData([{ a: 1 }], p.capabilities.defaults);
  assert.deepEqual(single.slice(0, 3), [{ a: 1 }, [], null]);
  assert.equal(single.length, 11);
  const multi = p.buildData([{ a: 1 }, { b: 2 }], { ...p.capabilities.defaults, geometryQuality: 'high', textureResolution: '4k' });
  assert.equal(multi[0], null);
  assert.deepEqual(multi[1], [{ image: { a: 1 }, caption: null }, { image: { b: 2 }, caption: null }]);
  assert.equal(multi[5], 25);
  assert.equal(multi[10], 2048);
});

test('HF: browser-reported results are validated and settle once', async () => {
  await store.set('hf_s1', { fnIndex: 11, eventId: 'e' });
  let t = await p.getTask('s1');
  assert.equal(t.status, 'IN_PROGRESS');
  assert.equal(t.clientStream?.url, `${SPACE}/gradio_api/queue/data?session_hash=s1`);

  await assert.rejects(p.reportResult('s1', { modelUrl: 'https://evil.example/x.glb' }), /Invalid model URL/);
  await assert.rejects(p.reportResult('s1', { modelUrl: `${SPACE}/gradio_api/file=/etc/passwd` }), /Invalid model URL/);
  await assert.rejects(p.reportResult('s1', { modelUrl: `${SPACE}/gradio_api/file=/tmp/../x.glb` }), /Invalid model URL/);

  const good = `${SPACE}/gradio_api/file=/tmp/gradio/abc/sample.glb`;
  await p.reportResult('s1', { modelUrl: good });
  await p.reportResult('s1', { error: 'late error is ignored' });
  t = await p.getTask('s1');
  assert.equal(t.status, 'SUCCEEDED');
  assert.equal(t.modelUrls.glb, good);

  await store.set('hf_s2', { fnIndex: 11, eventId: 'e' });
  await p.reportResult('s2', { error: 'You have exceeded your ZeroGPU quota (120s requested vs. 0s left).' });
  t = await p.getTask('s2');
  assert.equal(t.status, 'FAILED');
  assert.match(t.error!, /free Hugging Face GPU quota is used up/);
});
