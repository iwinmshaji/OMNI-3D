import { Box, Camera, Download, FileBox, ImageUp, Printer, Sparkles, Wand2 } from 'lucide-react';

/** Diagram: where to stand when photographing an object. */
export function PhotoGuide() {
  const cams = [
    { label: 'Front', x: 160, y: 205, req: true },
    { label: 'Back', x: 160, y: 25, req: true },
    { label: 'Left', x: 45, y: 115, req: true },
    { label: 'Right', x: 275, y: 115, req: true },
  ];
  return (
    <div className="glass grid gap-6 p-6 md:grid-cols-[320px_1fr]">
      <svg viewBox="0 0 320 240" className="w-full" role="img" aria-label="Camera positions around an object: front, back, left and right">
        <circle cx="160" cy="115" r="80" fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="4 6" />
        <rect x="135" y="92" width="50" height="46" rx="8" fill="#1a1a21" stroke="#e11d48" strokeWidth="1.5" />
        <text x="160" y="119" textAnchor="middle" fontSize="10" fill="#dce4f2">object</text>
        {cams.map((c) => (
          <g key={c.label}>
            <line x1={c.x} y1={c.y} x2="160" y2="115" stroke="rgba(225,29,72,0.35)" strokeDasharray="3 4" />
            <circle cx={c.x} cy={c.y} r="13" fill={c.label === 'Front' ? '#e11d48' : '#26262f'} stroke="#fda4af" strokeWidth="1" />
            <rect x={c.x - 6} y={c.y - 4} width="12" height="8" rx="2" fill="#fff" />
            <circle cx={c.x} cy={c.y} r="2.5" fill="#e11d48" />
            <text x={c.x} y={c.y + (c.y > 150 ? 28 : c.y < 60 ? -18 : 28)} textAnchor="middle" fontSize="10" fill="#dce4f2">{c.label}</text>
          </g>
        ))}
      </svg>
      <div className="space-y-3 text-sm">
        <h3 className="font-display text-lg font-semibold text-white">How to photograph your object</h3>
        <ul className="space-y-2 text-frost-400">
          <li>• <b className="text-frost-200">Front first.</b> It’s the main reference — keep the object centred and fully in frame.</li>
          <li>• Walk around it: <b className="text-frost-200">back, left, right</b> at the same height and distance. A top view is optional.</li>
          <li>• Use soft, even light. Avoid harsh shadows, reflections and motion blur.</li>
          <li>• A plain, contrasting background (or a transparent PNG cut-out) gives the cleanest result.</li>
          <li>• One photo works — extra angles usually make the shape more accurate.</li>
        </ul>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const steps = [
    { icon: ImageUp, title: 'Upload', text: 'Add 1–4 photos of the same object and label each view.' },
    { icon: Wand2, title: 'Generate', text: 'The AI reconstructs geometry and paints realistic textures.' },
    { icon: Box, title: 'Inspect', text: 'Rotate, zoom, pan, check the wireframe and lighting in 3D.' },
    { icon: Download, title: 'Download', text: 'Export GLB, OBJ, FBX or STL — ready for Blender.' },
  ];
  return (
    <section id="how" className="scroll-mt-24">
      <h2 className="section-title">How it works</h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.title} className="glass p-5">
            <div className="flex items-center justify-between">
              <s.icon className="h-6 w-6 text-blood-400" />
              <span className="font-display text-3xl font-bold text-white/10">0{i + 1}</span>
            </div>
            <h3 className="mt-3 font-display font-semibold text-white">{s.title}</h3>
            <p className="mt-1 text-sm text-frost-400">{s.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Formats() {
  const f = [
    { icon: Sparkles, name: 'GLB', text: 'Binary glTF. Geometry, PBR materials and textures in one file. Best all-rounder for web and Blender.' },
    { icon: FileBox, name: 'OBJ', text: 'Universal mesh format. Delivered as a .zip with the MTL material file and texture maps.' },
    { icon: Camera, name: 'FBX', text: 'Industry format for Maya, 3ds Max, Unity and Unreal pipelines.' },
    { icon: Printer, name: 'STL', text: 'Geometry only, for 3D printing and CAD. Does not keep colours or textures.' },
  ];
  return (
    <section id="formats" className="scroll-mt-24">
      <h2 className="section-title">Supported formats</h2>
      <p className="mt-2 text-sm text-frost-400">Input: JPG, JPEG, PNG, WebP. Output: only formats the AI provider actually generated are offered for download.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {f.map((x) => (
          <div key={x.name} className="glass p-5">
            <x.icon className="h-6 w-6 text-blood-400" />
            <h3 className="mt-3 font-display text-xl font-bold text-white">{x.name}</h3>
            <p className="mt-1 text-sm text-frost-400">{x.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FAQ() {
  const qa = [
    ['Do I need an account?', 'No. There is no login, signup or email. A random, temporary session cookie keeps your generations private to your browser.'],
    ['How long does generation take?', 'Usually a few minutes, depending on quality settings and the provider’s queue. Progress shown is the real progress reported by the AI provider.'],
    ['Why does it say my model can’t be cancelled?', 'The AI provider decides when a model can be cancelled. Meshy allows it only while queued; Tripo doesn’t support cancelling, so the model finishes on its own.'],
    ['How many photos should I use?', 'One works. Front + back + left + right usually gives the most accurate shape and proportions.'],
    ['Will it open in Blender?', 'Yes — GLB, OBJ (with its MTL and textures), FBX and STL all import into Blender.'],
    ['What happens to my images?', 'They are validated, stripped of metadata, sent to the AI provider and deleted from Omni3D’s temporary storage. Records expire automatically within 24 hours.'],
  ];
  return (
    <section id="faq" className="scroll-mt-24">
      <h2 className="section-title">FAQ</h2>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {qa.map(([q, a]) => (
          <details key={q} className="glass group p-5">
            <summary className="cursor-pointer list-none font-medium text-white marker:hidden">
              <span className="mr-2 text-blood-400 transition group-open:rotate-45 inline-block">+</span>{q}
            </summary>
            <p className="mt-2 text-sm text-frost-400">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
