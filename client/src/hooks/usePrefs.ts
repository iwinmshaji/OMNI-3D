import { useEffect, useState } from 'react';

export interface Prefs { reduceMotion: boolean; viewerBg: string; autoRotate: boolean }
const KEY = 'omni3d.prefs';
const DEFAULTS: Prefs = { reduceMotion: false, viewerBg: '#0a0a0e', autoRotate: true };

function load(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; }
  catch { return DEFAULTS; }
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(load);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ }
    document.documentElement.classList.toggle('reduce-motion', prefs.reduceMotion);
  }, [prefs]);
  const update = (p: Partial<Prefs>) => setPrefs((cur) => ({ ...cur, ...p }));
  return [prefs, update] as const;
}
