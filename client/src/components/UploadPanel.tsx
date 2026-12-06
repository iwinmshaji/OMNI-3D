import { useRef, useState } from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { ArrowLeft, ArrowRight, CloudUpload, ImagePlus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { ACCEPTED, MAX_RAW_MB, formatBytes } from '../services/images';
import { VIEWS, type RefImage, type View } from '../types';

interface Props {
  images: RefImage[];
  onChange: (images: RefImage[]) => void;
  maxImages: number;
  disabled?: boolean;
}

const nextFreeView = (used: View[]) => VIEWS.find((v) => !used.includes(v)) ?? 'front';
const makeRef = (file: File, view: View): RefImage => ({ id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), view });

export function UploadPanel({ images, onChange, maxImages, disabled }: Props) {
  const [errors, setErrors] = useState<string[]>([]);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);

  const onDrop = (accepted: File[], rejected: FileRejection[]) => {
    const errs = rejected.map((r) => `${r.file.name}: ${r.errors[0]?.code === 'file-too-large'
      ? `larger than ${MAX_RAW_MB} MB` : r.errors[0]?.code === 'file-invalid-type' ? 'only JPG, PNG and WebP are supported' : r.errors[0]?.message}`);
    const room = maxImages - images.length;
    if (accepted.length > room) errs.push(`You can use up to ${maxImages} images — ${accepted.length - room} ignored.`);
    const next = [...images];
    for (const f of accepted.slice(0, Math.max(room, 0))) next.push(makeRef(f, nextFreeView(next.map((i) => i.view))));
    setErrors(errs);
    onChange(next);
  };

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop, accept: ACCEPTED, maxSize: MAX_RAW_MB * 1024 * 1024, disabled: disabled || images.length >= maxImages, noClick: images.length > 0,
  });

  const remove = (id: string) => {
    const img = images.find((i) => i.id === id);
    if (img) URL.revokeObjectURL(img.previewUrl);
    onChange(images.filter((i) => i.id !== id));
  };
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...images];
    [next[idx], next[idx + dir]] = [next[idx + dir], next[idx]];
    onChange(next);
  };
  const setView = (id: string, view: View) => {
    // swap labels so every view stays unique
    const current = images.find((i) => i.id === id)!.view;
    onChange(images.map((i) => (i.id === id ? { ...i, view } : i.view === view ? { ...i, view: current } : i)));
  };
  const replace = (file: File | undefined) => {
    const id = replaceTarget.current;
    if (!file || !id) return;
    if (!Object.keys(ACCEPTED).includes(file.type)) return setErrors([`${file.name}: only JPG, PNG and WebP are supported`]);
    if (file.size > MAX_RAW_MB * 1024 * 1024) return setErrors([`${file.name}: larger than ${MAX_RAW_MB} MB`]);
    onChange(images.map((i) => (i.id === id ? (URL.revokeObjectURL(i.previewUrl), makeRef(file, i.view)) : i)));
    setErrors([]);
  };

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={`glass group relative cursor-pointer overflow-hidden p-6 transition ${isDragActive ? 'glass-glow scale-[1.01]' : 'hover:border-blood-500/40'} ${images.length ? 'cursor-default' : ''}`}
      >
        <input {...getInputProps()} aria-label="Upload reference images" />
        {images.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-6 text-center sm:flex-row sm:text-left">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-blood-500/40 bg-blood-500/10 text-blood-400 shadow-[0_0_30px_-5px_rgba(225,29,72,0.6)]">
              <CloudUpload className="h-7 w-7" />
            </div>
            <div className="flex-1">
              <p className="font-display text-lg font-semibold text-white">{isDragActive ? 'Drop your photos here' : 'Drag & drop your images here'}</p>
              <p className="text-sm text-frost-400">or click to browse · JPG, PNG, WebP · 1–{maxImages} photos of the same object</p>
            </div>
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {images.map((img, idx) => (
                <li key={img.id} className={`relative overflow-hidden rounded-xl border bg-ink-900/80 ${img.view === 'front' ? 'border-blood-500/70 shadow-[0_0_24px_-6px_rgba(225,29,72,0.7)]' : 'border-white/10'}`}>
                  <img src={img.previewUrl} alt={`${img.view} reference`} className="aspect-square w-full bg-ink-950 object-contain" />
                  {img.view === 'front' && (
                    <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-blood-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      <Star className="h-3 w-3 fill-current" /> Front
                    </span>
                  )}
                  <div className="space-y-1.5 p-2">
                    <div className="flex items-center gap-1.5">
                      <select value={img.view} onChange={(e) => setView(img.id, e.target.value as View)} disabled={disabled}
                        aria-label={`View for image ${idx + 1}`}
                        className="min-w-0 flex-1 rounded-md border border-white/10 bg-ink-800 px-1.5 py-1 text-xs capitalize text-white">
                        {VIEWS.map((v) => <option key={v} value={v}>{v}{v === 'top' ? ' (optional)' : ''}</option>)}
                      </select>
                      <span className="text-[10px] text-frost-400">{formatBytes(img.file.size)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex gap-1">
                        <SmallBtn label="Move left" disabled={disabled || idx === 0} onClick={() => move(idx, -1)}><ArrowLeft /></SmallBtn>
                        <SmallBtn label="Move right" disabled={disabled || idx === images.length - 1} onClick={() => move(idx, 1)}><ArrowRight /></SmallBtn>
                      </div>
                      <div className="flex gap-1">
                        {img.view !== 'front' && <SmallBtn label="Set as front" disabled={disabled} onClick={() => setView(img.id, 'front')}><Star /></SmallBtn>}
                        <SmallBtn label="Replace" disabled={disabled} onClick={() => { replaceTarget.current = img.id; replaceInput.current?.click(); }}><RefreshCw /></SmallBtn>
                        <SmallBtn label="Remove" disabled={disabled} onClick={() => remove(img.id)}><Trash2 /></SmallBtn>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
              {images.length < maxImages && !disabled && (
                <li>
                  <button type="button" onClick={open}
                    className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 text-frost-400 transition hover:border-blood-500/60 hover:text-white">
                    <ImagePlus className="h-6 w-6" />
                    <span className="text-xs">Add {nextFreeView(images.map((i) => i.view))} view</span>
                  </button>
                </li>
              )}
            </ul>
            {isDragActive && <div className="absolute inset-0 grid place-items-center bg-ink-950/70 font-display text-white">Drop to add</div>}
          </>
        )}
      </div>
      <input ref={replaceInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { replace(e.target.files?.[0]); e.target.value = ''; }} />
      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-xl border border-blood-500/40 bg-blood-900/40 px-4 py-3 text-sm text-blood-300">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {images.length === 1 && (
        <p className="text-xs text-frost-400">One photo works. Adding back, left and right views usually gives a more accurate shape.</p>
      )}
    </div>
  );
}

function SmallBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
      className="grid h-6 w-6 place-items-center rounded-md border border-white/10 text-frost-400 transition hover:border-blood-500/60 hover:text-white disabled:opacity-30 [&>svg]:h-3 [&>svg]:w-3">
      {children}
    </button>
  );
}
