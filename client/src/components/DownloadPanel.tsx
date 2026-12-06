import { useEffect, useState } from 'react';
import { zipSync } from 'fflate';
import { Download, Loader2 } from 'lucide-react';
import { formatBytes } from '../services/images';
import type { ResultFile, TaskResult } from '../types';

const INFO: Record<string, string> = {
  glb: 'Single file with textures — best for web, Blender, Unity, Unreal',
  obj: '.zip with OBJ + MTL + texture maps',
  fbx: 'Animation & game engines (Maya, 3ds Max, Unity)',
  stl: 'Geometry only, for 3D printing — no textures',
};

// MTL map statements → texture_urls keys returned by the provider
const MTL_MAP: Record<string, string> = { map_kd: 'base_color', map_pm: 'metallic', map_pr: 'roughness', norm: 'normal', map_bump: 'normal', bump: 'normal' };

export function DownloadPanel({ result }: { result: TaskResult }) {
  return (
    <div className="glass space-y-3 p-5">
      <h3 className="font-display text-lg font-semibold text-white">Download model</h3>
      {result.files.map((f) => <DownloadButton key={f.format} file={f} taskId={result.taskId} />)}
      <p className="pt-1 text-xs text-frost-400">Files are original outputs from the AI provider and open in Blender. Links expire, so download what you need soon.</p>
    </div>
  );
}

function DownloadButton({ file, taskId }: { file: ResultFile; taskId: string }) {
  const [size, setSize] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = `omni3d-${taskId.slice(0, 8)}`;
  const bundled = file.format === 'obj' && (file.bundle?.length ?? 0) > 0;

  useEffect(() => {
    // size is shown only when the file server reports it
    fetch(file.assetUrl, { method: 'HEAD' })
      .then((r) => { const n = Number(r.headers.get('content-length')); if (r.ok && n > 0) setSize(n); })
      .catch(() => {});
  }, [file.assetUrl]);

  const downloadObjZip = async () => {
    setBusy(true); setError(null);
    try {
      const get = async (url: string) => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`Could not fetch a model file (${r.status}).`);
        return new Uint8Array(await r.arrayBuffer());
      };
      const objBytes = await get(file.assetUrl);
      const mtlEntry = file.bundle!.find((b) => b.name === 'model.mtl');
      const textures = file.bundle!.filter((b) => b.map && b.name.startsWith('texture_0_'));
      const files: Record<string, Uint8Array> = {};
      for (const t of textures) files[t.name] = await get(t.url);

      // point the OBJ at our MTL, and the MTL's texture maps at the files in this zip
      const objText = new TextDecoder().decode(objBytes).replace(/^mtllib .*$/m, 'mtllib model.mtl');
      files['model.obj'] = new TextEncoder().encode(mtlEntry ? objText : objText.replace(/^mtllib .*$/m, ''));
      if (mtlEntry) {
        const mtl = new TextDecoder().decode(await get(mtlEntry.url)).replace(/^(\s*)(map_Kd|map_Pm|map_Pr|map_Bump|bump|norm)(\s.*?)?(\S+)\s*$/gim,
          (line, ws, key: string, opts = '') => {
            const tex = textures.find((t) => t.map === MTL_MAP[key.toLowerCase()]);
            return tex ? `${ws}${key}${opts}${tex.name}` : line;
          });
        files['model.mtl'] = new TextEncoder().encode(mtl);
      }
      const blob = new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}-obj.zip` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <>
      <span className="flex items-center gap-3">
        <span className="grid h-9 w-12 place-items-center rounded-lg border border-blood-500/40 bg-blood-500/10 font-display text-xs font-bold text-blood-300">{file.format.toUpperCase()}</span>
        <span className="text-left">
          <span className="block text-sm font-medium text-white">{file.format.toUpperCase()}{(bundled || file.ext === 'zip') && ' (.zip)'} {size && <span className="text-xs font-normal text-frost-400">· {formatBytes(size)}{bundled && ' + textures'}</span>}</span>
          <span className="block text-xs text-frost-400">{INFO[file.format]}</span>
        </span>
      </span>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-blood-400" />}
    </>
  );

  const cls = 'flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2.5 transition hover:border-blood-500/60 hover:bg-blood-500/10';
  return (
    <div>
      {bundled
        ? <button type="button" className={cls} onClick={downloadObjZip} disabled={busy}>{content}</button>
        : <a className={cls} href={file.downloadUrl} download={`${name}.${file.ext}`}>{content}</a>}
      {error && <p className="mt-1 text-xs text-blood-300">{error}</p>}
    </div>
  );
}
