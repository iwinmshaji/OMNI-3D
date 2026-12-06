import { useEffect, useRef, useState } from 'react';
import { Menu, Settings2, ShieldCheck, X } from 'lucide-react';
import { Logo } from './Logo';
import type { Prefs } from '../hooks/usePrefs';

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#formats', label: 'Supported formats' },
  { href: '#faq', label: 'FAQ' },
];

export function Header({ prefs, onPrefs }: { prefs: Prefs; onPrefs: (p: Partial<Prefs>) => void }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setSettingsOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-8 md:flex" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="text-sm text-frost-400 transition hover:text-white">{n.label}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-blood-500/40 bg-blood-500/10 px-3 py-1 text-xs font-medium text-blood-300 sm:flex">
            <ShieldCheck className="h-3.5 w-3.5" /> No login required
          </span>
          <div className="relative" ref={menuRef}>
            <button className="icon-btn" aria-label="Settings" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((o) => !o)}>
              <Settings2 className="h-4 w-4" />
            </button>
            {settingsOpen && (
              <div className="glass fade-in absolute right-0 mt-2 w-64 space-y-3 p-4 text-sm" role="menu">
                <p className="font-display font-semibold text-white">Preferences</p>
                <Toggle label="Reduce motion" checked={prefs.reduceMotion} onChange={(v) => onPrefs({ reduceMotion: v })} />
                <Toggle label="Auto-rotate models" checked={prefs.autoRotate} onChange={(v) => onPrefs({ autoRotate: v })} />
                <label className="flex items-center justify-between gap-3">
                  <span>Default viewer background</span>
                  <input type="color" value={prefs.viewerBg} onChange={(e) => onPrefs({ viewerBg: e.target.value })}
                    className="h-7 w-10 cursor-pointer rounded border border-white/10 bg-transparent" aria-label="Default viewer background" />
                </label>
              </div>
            )}
          </div>
          <button className="icon-btn md:hidden" aria-label="Menu" aria-expanded={navOpen} onClick={() => setNavOpen((o) => !o)}>
            {navOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {navOpen && (
        <nav className="border-t border-white/[0.06] px-4 py-3 md:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setNavOpen(false)} className="block py-2 text-frost-200">{n.label}</a>
          ))}
        </nav>
      )}
    </header>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span>{label}{hint && <span className="block text-xs text-frost-400">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-blood-500' : 'bg-ink-600'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}
