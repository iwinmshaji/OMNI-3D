import type { AppConfig, GenerationSettings, TaskResult, TaskStatusResponse } from '../types';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError('Network error — check your connection and that the Omni3D server is running.', 0, 'NETWORK');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.error?.message ?? `Request failed (${res.status}).`, res.status, body?.error?.code ?? 'HTTP_ERROR');
  }
  return body as T;
}

export const api = {
  config: () => request<AppConfig>('/api/config'),

  upload: (images: { blob: Blob; name: string; view: string }[]) => {
    const fd = new FormData();
    images.forEach((i) => fd.append('images', i.blob, i.name));
    fd.append('views', JSON.stringify(images.map((i) => i.view)));
    return request<{ uploadId: string }>('/api/upload', { method: 'POST', body: fd });
  },

  generate: (uploadId: string, settings: GenerationSettings) =>
    request<{ taskId: string; mode: string }>('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, settings }),
    }),

  status: (taskId: string) => request<TaskStatusResponse>(`/api/generate/${taskId}/status`),
  result: (taskId: string) => request<TaskResult>(`/api/generate/${taskId}/result`),
  complete: (taskId: string, body: { modelUrl?: string; error?: string }) =>
    request<{ ok: boolean }>(`/api/generate/${taskId}/complete`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
  cancel: (taskId: string) => request<{ deleted: boolean }>(`/api/generate/${taskId}`, { method: 'DELETE' }),
};
