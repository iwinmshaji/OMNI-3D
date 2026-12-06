import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Boxes, Layers, Loader2, Plus, RotateCw, Sparkles, Wand2 } from 'lucide-react';
import { api } from '../services/api';
import { useGeneration } from '../hooks/useGeneration';
import { usePrefs } from '../hooks/usePrefs';
import { Header } from '../components/Header';
import { UploadPanel } from '../components/UploadPanel';
import { SettingsPanel } from '../components/SettingsPanel';
import { GenerationProgress } from '../components/GenerationProgress';
import { ModelViewer } from '../components/ModelViewer';
import { DownloadPanel } from '../components/DownloadPanel';
import { FAQ, Formats, HowItWorks, PhotoGuide } from '../components/InfoSections';
import { Footer } from '../components/Footer';
import type { AppConfig, GenerationSettings, RefImage } from '../types';

export default function Home() {
  const [prefs, setPrefs] = usePrefs();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [images, setImages] = useState<RefImage[]>([]);
  const [settings, setSettings] = useState<GenerationSettings | null>(null);
  const gen = useGeneration();
  const workRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.config()
      .then((c) => { setConfig(c); setSettings(c.provider.defaults); })
      .catch((e: Error) => setConfigError(e.message));
  }, []);

  const busy = ['uploading', 'submitting', 'processing', 'finalizing'].includes(gen.phase);
  const multiNoFront = images.length > 1 && !images.some((i) => i.view === 'front');
  const canGenerate = !!config?.configured && !!settings && images.length > 0 && !busy && !multiNoFront;

  useEffect(() => {
    if (gen.phase !== 'idle') workRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [gen.phase === 'idle']); // eslint-disable-line react-hooks/exhaustive-deps

  const startOver = () => {
    images.forEach((i) => URL.revokeObjectURL(i.previewUrl));
    setImages([]);
    gen.reset();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <div className="page-bg" aria-hidden />
      <Header prefs={prefs} onPrefs={setPrefs} />

      <main id="top">
        {/* HERO — the artwork sets the colour palette for the whole site */}
        <section className="relative isolate overflow-hidden">
          <div className="hero-art absolute inset-0 -z-20" aria-hidden />
          <div className="hero-shade absolute inset-0 -z-10" aria-hidden />
          <div className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:pb-24 lg:pt-20">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-ink-900/60 px-3 py-1 text-xs text-frost-200 backdrop-blur">
                <Sparkles className="h-3.5 w-3.5 text-blood-400" /> AI-powered image to 3D
              </span>
              <h1 className="mt-5 font-display text-5xl font-bold leading-[1.02] tracking-tight text-white sm:text-6xl lg:text-7xl">
                Turn Any Photo <br />Into a <span className="text-glow">3D Model.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-frost-200/90">Upload your reference images and let AI build a textured 3D model.</p>

              <div className="mt-6 flex flex-wrap gap-6 text-sm text-frost-200">
                <Feature icon={Layers} label="Multi-view support" />
                <Feature icon={Boxes} label="Realistic textures" />
                <Feature icon={RotateCw} label="GLB · OBJ · FBX · STL" />
              </div>

              {configError && <Banner>Can’t reach the Omni3D server: {configError}</Banner>}
              {config && !config.configured && (
                <Banner>The server has no {config.provider.name} API key yet. Add <code className="text-white">{config.provider.name.toUpperCase()}_API_KEY</code> to server/.env to enable generation.</Banner>
              )}

              <div className="mt-8 space-y-4">
                <UploadPanel images={images} onChange={setImages} maxImages={config?.provider.maxImages ?? 4} disabled={busy} />
                {config && settings && <SettingsPanel caps={config.provider} value={settings} onChange={setSettings} disabled={busy} />}
                {multiNoFront && <p className="text-sm text-blood-300">Mark one image as the Front view — it’s used as the primary reference.</p>}
                <div className="flex flex-wrap items-center gap-4">
                  <button className="btn-primary text-base" disabled={!canGenerate} onClick={() => settings && gen.start(images, settings)}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Wand2 className="h-5 w-5" />}
                    {busy ? 'Generating…' : 'Generate 3D Model'}
                  </button>
                  <span className="text-xs text-frost-400">
                    {images.length === 0 ? 'Add at least one photo to start' : `${images.length} reference${images.length > 1 ? 's' : ''} · ${images.length > 1 ? 'multi-view' : 'single-image'} mode`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* GENERATION + RESULT */}
        <div ref={workRef} className="mx-auto max-w-7xl scroll-mt-20 px-4 sm:px-6">
          {busy && gen.phase !== 'finalizing' && (
            <div className="mt-10">
              <GenerationProgress images={images} phase={gen.phase} status={gen.status} providerName={config?.provider.name ?? 'Provider'}
                onCancel={gen.cancel} cancelMsg={gen.cancelMsg} />
            </div>
          )}
          {gen.phase === 'finalizing' && (
            <div className="glass mx-auto mt-10 flex max-w-xl items-center gap-3 p-5 text-frost-200"><Loader2 className="h-5 w-5 animate-spin text-blood-400" /> Preparing downloadable files…</div>
          )}

          {gen.phase === 'error' && (
            <div className="glass mx-auto mt-10 max-w-2xl border-blood-500/40 p-6" role="alert">
              <p className="flex items-center gap-2 font-display text-lg font-semibold text-white"><AlertTriangle className="h-5 w-5 text-blood-400" /> Generation failed</p>
              <p className="mt-2 text-sm text-frost-200">{gen.error}</p>
              <div className="mt-4 flex gap-3">
                {images.length > 0 && settings && <button className="btn-primary" onClick={() => gen.start(images, settings)}><RotateCw className="h-4 w-4" /> Try again</button>}
                <button className="btn-ghost" onClick={startOver}>Start over</button>
              </div>
            </div>
          )}

          {gen.phase === 'cancelled' && (
            <div className="glass mx-auto mt-10 flex max-w-2xl items-center justify-between gap-4 p-6">
              <p className="text-frost-200">Generation cancelled. No model was created.</p>
              <button className="btn-ghost" onClick={gen.reset}>Back to upload</button>
            </div>
          )}

          {gen.phase === 'done' && gen.result && (
            <section className="fade-in mt-10" aria-label="Result">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="section-title">Your 3D model is ready</h2>
                  <p className="text-sm text-frost-400">Rotate, zoom and inspect it, then download in your preferred format.</p>
                </div>
                <button className="btn-ghost" onClick={startOver}><Plus className="h-4 w-4" /> Generate another model</button>
              </div>
              <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
                <ModelViewer url={gen.result.modelUrl} defaultBg={prefs.viewerBg} autoRotate={prefs.autoRotate && !prefs.reduceMotion} />
                <DownloadPanel result={gen.result} />
              </div>
            </section>
          )}
        </div>

        <div className="mx-auto mt-20 max-w-7xl space-y-20 px-4 sm:px-6">
          <section aria-label="Photo guide"><PhotoGuide /></section>
          <HowItWorks />
          <Formats />
          <FAQ />
        </div>
      </main>
      <Footer />
    </>
  );
}

function Feature({ icon: Icon, label }: { icon: typeof Layers; label: string }) {
  return <span className="flex items-center gap-2"><Icon className="h-4 w-4 text-blood-400" />{label}</span>;
}

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 flex items-start gap-2 rounded-xl border border-blood-500/40 bg-blood-900/50 px-4 py-3 text-sm text-blood-300 backdrop-blur">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
    </p>
  );
}
