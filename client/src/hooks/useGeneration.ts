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

  const stop = () => window.clearTimeout(timer.current);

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
