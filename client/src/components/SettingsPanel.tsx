import { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Toggle } from './Header';
import type { GenerationSettings, ModelFormat, ProviderCapabilities } from '../types';

const LABELS: Record<string, string> = {
  standard: 'Standard', high: 'High', ultra: 'Ultra', '2k': '2K', '4k': '4K', '8k': '8K', low: 'Low', medium: 'Medium',
};

interface Props { caps: ProviderCapabilities; value: GenerationSettings; onChange: (s: GenerationSettings) => void; disabled?: boolean }

export function SettingsPanel({ caps, value, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const label = (v: string) => caps.labels?.[v] ?? LABELS[v];
  const set = <K extends keyof GenerationSettings>(k: K, v: GenerationSettings[K]) => onChange({ ...value, [k]: v });
  const toggleFormat = (f: ModelFormat) => {
    const next = value.formats.includes(f) ? value.formats.filter((x) => x !== f) : [...value.formats, f];
    if (next.length) set('formats', next);
  };

  return (
    <div className="glass">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center justify-between px-5 py-3.5 text-left">
        <span className="flex items-center gap-2 font-display font-semibold text-white">
          <SlidersHorizontal className="h-4 w-4 text-blood-400" /> Generation settings
        </span>
        <span className="flex items-center gap-2 text-xs text-frost-400">
          {label(value.geometryQuality)} · {value.texture ? `Textured ${label(value.textureResolution)}` : 'No texture'} · {value.formats.map((f) => f.toUpperCase()).join('/')}
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {open && (
        <fieldset disabled={disabled} className="fade-in grid gap-5 border-t border-white/[0.06] px-5 py-4 sm:grid-cols-2">
          <Group label="Geometry quality" hint="Higher = more detailed mesh, takes longer">
            {caps.geometryQuality.map((q) => <Chip key={q} on={value.geometryQuality === q} onClick={() => set('geometryQuality', q)}>{label(q)}</Chip>)}
          </Group>
          <Group label="Polygon density">
            {caps.polygonDensity.map((d) => <Chip key={d} on={value.polygonDensity === d} onClick={() => set('polygonDensity', d)}>{label(d)}</Chip>)}
          </Group>
          <div className="space-y-3">
            {caps.textureToggle !== false && <Toggle label="Texture generation" checked={value.texture} onChange={(v) => set('texture', v)} />}
            {caps.pbr && value.texture && (
              <Toggle label="PBR materials" hint="Metallic, roughness & normal maps" checked={value.pbr} onChange={(v) => set('pbr', v)} />
            )}
          </div>
          {value.texture && (
            <Group label={caps.labels ? 'Texture quality' : 'Texture resolution'}>
              {caps.textureResolution.map((r) => <Chip key={r} on={value.textureResolution === r} onClick={() => set('textureResolution', r)}>{label(r)}</Chip>)}
            </Group>
          )}
          <Group label="Output formats" hint={`GLB is always included for the 3D preview${caps.formatsNote ? `. ${caps.formatsNote}` : ''}`}>
            {caps.formats.map((f) => (
              <Chip key={f} on={value.formats.includes(f) || f === 'glb'} onClick={() => f !== 'glb' && toggleFormat(f)}>{f.toUpperCase()}</Chip>
            ))}
          </Group>
          <div className="flex items-end">
            <button type="button" className="text-xs text-frost-400 underline-offset-4 hover:text-white hover:underline" onClick={() => onChange(caps.defaults)}>
              Reset to recommended defaults
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}

function Group({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm text-frost-200">{label}{hint && <span className="ml-2 text-xs text-frost-400">{hint}</span>}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" className="chip" aria-pressed={on} onClick={onClick}>{children}</button>;
}
