import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="mt-24 border-t border-white/[0.06] bg-ink-950/80">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div>
          <Logo />
          <p className="mt-3 text-sm text-frost-400">
            <b className="text-frost-200">About Omni3D.</b> Turn reference photos into textured 3D models with AI — no account, no friction.
            3D generation powered by Tripo3D / Meshy AI.
          </p>
        </div>
        <div className="text-sm">
          <p className="font-display font-semibold text-white">Supported formats</p>
          <p className="mt-2 text-frost-400">Upload: JPG, JPEG, PNG, WebP (1–4 images)</p>
          <p className="text-frost-400">Download: GLB, OBJ (+MTL & textures), FBX, STL</p>
        </div>
        <div className="text-sm">
          <p className="font-display font-semibold text-white">Privacy</p>
          <p className="mt-2 text-frost-400">
            No accounts and no analytics. Your photos are sent to the AI provider to generate the model, kept only in temporary storage,
            and expire automatically within 24 hours. Generated files are visible only to your browser session.
          </p>
        </div>
      </div>
      <p className="pb-6 text-center text-xs text-frost-400/60">© {new Date().getFullYear()} Omni3D</p>
    </footer>
  );
}
