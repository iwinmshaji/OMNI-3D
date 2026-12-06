import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Bounds, Center, ContactShadows, Environment, Grid, Html, Lightformer, OrbitControls, useBounds, useGLTF, useProgress } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { Box, Grid3x3, Maximize, Minimize, Orbit, Palette, RotateCcw, Sun } from 'lucide-react';

interface Props { url: string; defaultBg: string; autoRotate: boolean }

const BG_PRESETS = ['#0a0a0e', '#1a1a21', '#2a0a12', '#dce4f2'];

export function ModelViewer({ url, defaultBg, autoRotate: autoRotateDefault }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const controls = useRef<OrbitControlsImpl>(null);
  const [wireframe, setWireframe] = useState(false);
  const [grid, setGrid] = useState(true);
  const [floor, setFloor] = useState(true);
  const [autoRotate, setAutoRotate] = useState(autoRotateDefault);
  const [bg, setBg] = useState(defaultBg);
  const [fullscreen, setFullscreen] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen());
  const reset = () => { controls.current?.reset(); setResetKey((k) => k + 1); };

  return (
    <div ref={wrap} className={`relative overflow-hidden rounded-2xl border border-white/10 ${fullscreen ? 'h-screen' : 'h-[60vh] min-h-[380px] lg:h-[640px]'}`} style={{ background: bg }}>
      <Canvas shadows dpr={[1, 2]} camera={{ position: [2.5, 1.6, 3.2], fov: 40 }} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={[bg]} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[4, 6, 3]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]} />
        <directionalLight position={[-4, 2, -3]} intensity={0.6} color="#ff6b81" />
        {/* Studio reflections built locally — no external HDR download needed */}
        <Environment resolution={256}>
          <Lightformer intensity={2} position={[0, 4, 2]} scale={[6, 2, 1]} />
          <Lightformer intensity={1} position={[-4, 1, 0]} rotation-y={Math.PI / 2} scale={[4, 2, 1]} color="#ffd1da" />
          <Lightformer intensity={1} position={[4, 1, 0]} rotation-y={-Math.PI / 2} scale={[4, 2, 1]} color="#dce4f2" />
        </Environment>

        <Suspense fallback={<Loader />}>
          <Bounds fit clip observe margin={1.25}>
            <Fit resetKey={resetKey} />
            <Center top>
              <Model url={url} wireframe={wireframe} />
            </Center>
          </Bounds>
        </Suspense>

        {floor && <ContactShadows position={[0, 0, 0]} opacity={0.6} scale={10} blur={2.4} far={4} />}
        {grid && <Grid position={[0, -0.001, 0]} args={[10, 10]} cellColor="#3a0812" sectionColor="#e11d48" sectionThickness={1} cellThickness={0.6} fadeDistance={14} infiniteGrid />}
        <OrbitControls ref={controls} makeDefault enableDamping autoRotate={autoRotate} autoRotateSpeed={0.8} />
      </Canvas>

      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-wrap justify-center gap-1.5 rounded-xl border border-white/10 bg-ink-950/70 p-1.5 backdrop-blur" role="toolbar" aria-label="Viewer controls">
        <Tool label="Reset camera" onClick={reset}><RotateCcw /></Tool>
        <Tool label="Auto-rotate" pressed={autoRotate} onClick={() => setAutoRotate((v) => !v)}><Orbit /></Tool>
        <Tool label="Wireframe" pressed={wireframe} onClick={() => setWireframe((v) => !v)}><Box /></Tool>
        <Tool label="Grid" pressed={grid} onClick={() => setGrid((v) => !v)}><Grid3x3 /></Tool>
        <Tool label="Floor & shadows" pressed={floor} onClick={() => setFloor((v) => !v)}><Sun /></Tool>
        <div className="flex items-center gap-1 border-l border-white/10 pl-1.5" aria-label="Background colour">
          {BG_PRESETS.map((c) => (
            <button key={c} title={`Background ${c}`} aria-label={`Background ${c}`} onClick={() => setBg(c)}
              className={`h-6 w-6 rounded-md border ${bg === c ? 'border-blood-400' : 'border-white/20'}`} style={{ background: c }} />
          ))}
          <label className="icon-btn relative cursor-pointer" title="Custom background">
            <Palette className="h-4 w-4" />
            <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Custom background colour" />
          </label>
        </div>
        <Tool label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFullscreen}>{fullscreen ? <Minimize /> : <Maximize />}</Tool>
      </div>
      <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-ink-950/60 px-2 py-1 text-[11px] text-frost-400">
        Drag to rotate · Scroll/pinch to zoom · Right-drag/two-finger to pan
      </p>
    </div>
  );
}

function Model({ url, wireframe }: { url: string; wireframe: boolean }) {
  const { scene } = useGLTF(url);
  useEffect(() => {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => { (m as THREE.MeshStandardMaterial).wireframe = wireframe; });
    });
  }, [scene, wireframe]);
  return <primitive object={scene} />;
}

function Fit({ resetKey }: { resetKey: number }) {
  const bounds = useBounds();
  useEffect(() => { if (resetKey) bounds.refresh().clip().fit(); }, [resetKey, bounds]);
  return null;
}

function Loader() {
  const { progress } = useProgress();
  return (
    <Html center>
      <div className="whitespace-nowrap rounded-lg border border-white/10 bg-ink-950/80 px-4 py-2 text-sm text-frost-200">
        Loading model… {Math.round(progress)}%
      </div>
    </Html>
  );
}

function Tool({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="icon-btn [&>svg]:h-4 [&>svg]:w-4" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
