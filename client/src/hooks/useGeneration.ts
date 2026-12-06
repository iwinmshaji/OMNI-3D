import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../services/api';
import { prepareForUpload } from '../services/images';
import type { GenerationSettings, RefImage, TaskResult, TaskStatusResponse } from '../types';

export type Phase = 'idle' | 'uploading' | 'submitting' | 'processing' | 'finalizing' | 'done' | 'error' | 'cancelled';

const POLL_MS = 3000;
const STORAGE_KEY = 'omni3d.activeTask';

export function useGeneration() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [taskId, setTaskId] = useState<string | null>(null);
  const [status, setStatus] = useState<TaskStatusResponse | null>(null);
  const [result, setResult] = useState<TaskResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const failures = useRef(0);
  const stream = useRef<EventSource>();

  const stop = () => {
    window.clearTimeout(timer.current);
    stream.current?.close();
    stream.current = undefined;
  };

  const poll = useCallback((id: string) => {
    const tick = async () => {
      try {
        const s = await api.status(id);
        failures.current = 0;
        setStatus(s);
        if (s.status === 'SUCCEEDED') {
          setPhase('finalizing');
          setResult(await api.result(id));
          setPhase('done');
          return;
        }
        if (s.status === 'FAILED') {
          setError(s.error ?? 'The AI provider could not generate a model from these images.');
          setPhase('error');
          sessionStorage.removeItem(STORAGE_KEY);
          return;
        }
        if (s.status === 'CANCELED') {
          setPhase('cancelled');
          sessionStorage.removeItem(STORAGE_KEY);
          return;
        }
        if (s.clientStream) return listen(s);
        timer.current = window.setTimeout(tick, POLL_MS);
      } catch (e) {
        const err = e as ApiError;
        // transient network/rate-limit problems: back off and keep polling for a while
        if ((err.status === 0 || err.status === 429 || err.status >= 500) && ++failures.current < 8) {
          timer.current = window.setTimeout(tick, POLL_MS * failures.current);
          return;
        }
        setError(err.message);
        setPhase('error');
        if (err.status === 404) sessionStorage.removeItem(STORAGE_KEY);
      }
    };
    /**
     * Free Hugging Face provider: the GPU job only keeps running while someone listens to its event stream,
     * so the browser listens here and then reports the outcome to our server.
     */
    const listen = (s: TaskStatusResponse) => {
      const es = new EventSource(s.clientStream!.url);
      stream.current = es;
      let settled = false;
      const report = async (body: { modelUrl?: string; error?: string }) => {
        settled = true;
        es.close();
        stream.current = undefined;
        try { await api.complete(id, body); }
        catch (e) { setError((e as Error).message); setPhase('error'); return; }
        tick(); // the server now answers SUCCEEDED / FAILED
      };
      es.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.msg === 'estimation') setStatus({ ...s, status: 'PENDING', stage: 'queued', queuePosition: m.rank > 0 ? m.rank : null });
        else if (m.msg === 'process_starts') setStatus({ ...s, status: 'IN_PROGRESS', stage: 'generating', queuePosition: null });
        else if (m.msg === 'progress') {
          const p = m.progress_data?.[0];
          const pct = typeof p?.progress === 'number' ? p.progress * 100 : p?.length ? (p.index / p.length) * 100 : null;
          if (pct !== null) setStatus({ ...s, status: 'IN_PROGRESS', stage: 'generating', progress: Math.round(pct) });
        } else if (m.msg === 'process_completed') {
          const url = m.output?.data?.[2]?.url ?? m.output?.data?.[1]?.url;
          report(m.success && url ? { modelUrl: url } : { error: m.output?.error ?? m.output?.title ?? 'The free GPU service could not generate this model.' });
        } else if (m.msg === 'unexpected_error') report({ error: m.message ?? 'The free GPU service hit an unexpected error.' });
      };
      // shortcut: a page refresh drops this stream, which stops the job; the user then sees this error and retries
      es.onerror = () => { if (!settled) report({ error: 'Lost the connection to the free Hugging Face GPU service, so the job stopped. Please try again.' }); };
    };
    tick();
  }, []);

  // Resume a generation after a page refresh (same anonymous session cookie).
  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) { setTaskId(saved); setPhase('processing'); poll(saved); }
    return stop;
  }, [poll]);

  const start = useCallback(async (images: RefImage[], settings: GenerationSettings) => {
    stop();
    setError(null); setCancelMsg(null); setStatus(null); setResult(null);
    try {
      setPhase('uploading');
      // front first — the provider treats the first reference as the front view
      const ordered = [...images].sort((a, b) => Number(b.view === 'front') - Number(a.view === 'front'));
      const blobs = await prepareForUpload(ordered.map((i) => i.file));
      const { uploadId } = await api.upload(ordered.map((img, i) => ({ blob: blobs[i], name: img.file.name, view: img.view })));
      setPhase('submitting');
      const { taskId: id } = await api.generate(uploadId, settings);
      setTaskId(id);
      sessionStorage.setItem(STORAGE_KEY, id);
      setPhase('processing');
      poll(id);
    } catch (e) {
      setError((e as Error).message);
      setPhase('error');
    }
  }, [poll]);

  const cancel = useCallback(async () => {
    if (!taskId) return;
    try {
      await api.cancel(taskId);
      stop();
      sessionStorage.removeItem(STORAGE_KEY);
      setPhase('cancelled');
    } catch (e) {
      setCancelMsg((e as Error).message);
    }
  }, [taskId]);

  const reset = useCallback(() => {
    stop();
    sessionStorage.removeItem(STORAGE_KEY);
    setPhase('idle'); setTaskId(null); setStatus(null); setResult(null); setError(null); setCancelMsg(null);
  }, []);

  return { phase, taskId, status, result, error, cancelMsg, start, cancel, reset };
}
