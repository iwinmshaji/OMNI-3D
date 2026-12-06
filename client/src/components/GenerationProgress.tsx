import { Check, Loader2, X } from 'lucide-react';
import type { Phase } from '../hooks/useGeneration';
import type { RefImage, TaskStatusResponse } from '../types';

interface Props {
  images: RefImage[];
  phase: Phase;
  status: TaskStatusResponse | null;
  providerName: string;
  onCancel: () => void;
  cancelMsg: string | null;
}

export function GenerationProgress({ images, phase, status, providerName, onCancel, cancelMsg }: Props) {
  const s = status?.status;
  // Stage index derived only from real client phases and real provider statuses
  const current =
    phase === 'uploading' ? 0 :
    phase === 'submitting' ? 1 :
    phase === 'finalizing' || status?.stage === 'converting' ? 4 :
    s === 'IN_PROGRESS' ? 3 :
    2;
  const stages = [
    'Uploading references',
    `Sending to ${providerName}`,
    status?.queuePosition ? `Queued (${status.queuePosition} ahead of you)` : 'Waiting for the AI to start',
    'Generating 3D geometry & textures',
    status?.stage === 'converting' ? 'Converting to your extra download formats' : 'Preparing downloadable files',
  ];
  const pct = s === 'IN_PROGRESS' && typeof status?.progress === 'number' ? status.progress : null;
  const eta = estimate(status);

  return (
    <section className="glass glass-glow fade-in mx-auto max-w-4xl p-6 sm:p-8" aria-live="polite">
      <div className="grid items-center gap-8 md:grid-cols-[auto_1fr]">
        <Ring pct={pct} />
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Generating your 3D model…</h2>
          <p className="mt-1 text-sm text-frost-400">
            {pct !== null ? `${providerName} reports ${pct}% complete${status?.stage === 'converting' ? ' on the format conversion' : ''}.` : 'Progress is shown as soon as the provider reports it.'}
            {eta && ` About ${eta} left (estimated from the provider’s progress).`}
          </p>
          <ol className="mt-5 space-y-2.5">
            {stages.map((label, i) => (
              <li key={i} className={`flex items-center gap-3 text-sm ${i === current ? 'text-white' : i < current ? 'text-frost-400' : 'text-frost-400/50'}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full border ${i < current ? 'border-blood-500 bg-blood-500 text-white' : i === current ? 'border-blood-400' : 'border-white/15'}`}>
                  {i < current ? <Check className="h-3 w-3" /> : i === current ? <Loader2 className="h-3 w-3 animate-spin text-blood-400" /> : null}
                </span>
                {label}
                {i === current && <span className="text-xs text-blood-300">(current)</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-5">
        <div className="flex gap-2">
          {images.map((img) => (
            <figure key={img.id} className="relative">
              <img src={img.previewUrl} alt={`${img.view} reference`} className={`h-14 w-14 rounded-lg border bg-ink-950 object-contain ${img.view === 'front' ? 'border-blood-500/70' : 'border-white/10'}`} />
              <figcaption className="mt-1 text-center text-[10px] capitalize text-frost-400">{img.view}</figcaption>
            </figure>
          ))}
        </div>
        <div className="text-right">
          {status?.cancellable && (
            <button className="btn-ghost" onClick={onCancel}><X className="h-4 w-4" /> Cancel</button>
          )}
          {!status?.cancellable && (s === 'IN_PROGRESS' || s === 'PENDING') && (
            <p className="max-w-xs text-xs text-frost-400">{providerName} can’t cancel this model at this stage — it will finish on its own.</p>
          )}
          {cancelMsg && <p className="mt-2 max-w-xs text-xs text-blood-300">{cancelMsg}</p>}
        </div>
      </div>
    </section>
  );
}

function Ring({ pct }: { pct: number | null }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto h-36 w-36" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label="Generation progress">
      <svg viewBox="0 0 120 120" className={`h-full w-full -rotate-90 ${pct === null ? 'animate-spin [animation-duration:2.2s]' : ''}`}>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="url(#g)" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={pct === null ? c * 0.72 : c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-700" />
        <defs>
          <linearGradient id="g" x1="0" x2="1"><stop offset="0" stopColor="#fda4af" /><stop offset="1" stopColor="#e11d48" /></linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 grid place-items-center font-display text-3xl font-bold text-white drop-shadow-[0_0_12px_rgba(225,29,72,0.7)]">
        {pct === null ? <Loader2 className="h-7 w-7 animate-spin text-blood-400" /> : `${pct}%`}
      </div>
    </div>
  );
}

function estimate(status: TaskStatusResponse | null) {
  if (!status || status.status !== 'IN_PROGRESS' || !status.startedAt || !status.progress || status.progress < 10 || status.progress >= 100) return null;
  const elapsed = Date.now() - status.startedAt;
  if (elapsed <= 0) return null;
  const left = (elapsed / status.progress) * (100 - status.progress) / 1000;
  return left < 60 ? 'less than a minute' : `${Math.round(left / 60)} min`;
}
