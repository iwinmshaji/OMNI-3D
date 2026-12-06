export function Logo({ className = '' }: { className?: string }) {
  return (
    <a href="#top" className={`flex items-center gap-2.5 ${className}`} aria-label="Omni3D home">
      <svg viewBox="0 0 32 32" className="h-8 w-8 drop-shadow-[0_0_10px_rgba(225,29,72,0.6)]" aria-hidden>
        <path d="M16 3 28 9.5v13L16 29 4 22.5v-13z" fill="#0b0b0f" stroke="#e11d48" strokeWidth="2" strokeLinejoin="round" />
        <path d="M4 9.5 16 16l12-6.5M16 16v13" fill="none" stroke="#f5f7fb" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight text-white">Omni<span className="text-blood-500">3D</span></span>
    </a>
  );
}
