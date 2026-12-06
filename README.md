# Omni3D — AI Image-to-3D Generator

Upload 1–4 photos of an object → Meshy AI builds a textured 3D model → inspect it in an interactive Three.js viewer → download GLB, OBJ (+MTL & textures), FBX or STL. No login, no accounts.

**Stack:** React + Vite + TypeScript + Tailwind v4 + React Three Fiber/Drei · Node + Express + TypeScript + Multer + Sharp + Zod + Axios · Meshy API · Netlify (static site + Functions + Blobs).

---

## 1. Requirements

- **Node.js 20+** (`node -v`)
- An AI provider (set `AI_PROVIDER` to match):
  - **Hugging Face** (free, daily GPU limit) — `AI_PROVIDER=huggingface` + a free token from https://huggingface.co/settings/tokens → `HF_TOKEN`. Runs Microsoft TRELLIS on a public Space; GLB output; the browser keeps the job's connection open, so keep the tab open while it generates.
  - **Tripo3D** (default, free API credits on new accounts) — https://platform.tripo3d.ai → API Keys → `TRIPO_API_KEY`
  - **Meshy** (paid plan only) — https://www.meshy.ai/settings/api → `MESHY_API_KEY`

With Tripo, generation produces a GLB. If you tick OBJ/FBX/STL, Omni3D asks Tripo to convert the model afterwards; each conversion uses extra credits, so only GLB is selected by default. Tripo has no cancel endpoint, so Cancel isn't offered for Tripo jobs.

## 2. Run locally (test first)

```bash
# from the project folder
npm install                         # installs server + client (npm workspaces)
cp server/.env.example server/.env  # Windows: copy server\.env.example server\.env
# open server/.env and set TRIPO_API_KEY=your_key (AI_PROVIDER=tripo)
npm run dev
```

Open **http://localhost:5173**. Vite (5173) proxies `/api` and `/asset-proxy` to the Express API (8787).

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Client + API with hot reload |
| `npm start` | Builds everything and serves the app + API on **http://localhost:8787** (production mode, one port) |
| `npm test` | Server tests (validation, ownership checks, Meshy request mapping) |
| `npm run typecheck` | TypeScript check for both packages |

## 3. Deploy to Netlify

1. Push this folder to a GitHub repo (the `.gitignore` already excludes `node_modules`, `.env`, `dist`).
2. Netlify → **Add new site → Import an existing project** → pick the repo.
   Build settings are read from `netlify.toml` — leave them as they are
   (build `npm run build`, publish `client/dist`, functions `netlify/functions`).
3. **Site configuration → Environment variables** → add `AI_PROVIDER=tripo` and `TRIPO_API_KEY` (or `MESHY_API_KEY`) (and optionally any other value from `server/.env.example`).
4. Deploy. Nothing else to set up: temporary storage uses **Netlify Blobs** automatically, and an hourly scheduled function cleans up expired records.

Netlify CLI alternative: `npm i -g netlify-cli && netlify deploy --build --prod` (`netlify dev` also runs the full Netlify setup locally).

How it maps on Netlify:
- `/api/*` → `netlify/functions/api.ts` (the same Express app, via `serverless-http`)
- `/asset-proxy?u=…` → `netlify/edge-functions/asset-proxy.ts` streams signed Meshy/Tripo files (same-origin model loading and downloads, no size limits; only provider hosts allowed)
- `/*` → the React app

## 4. Project structure

```
server/src/
  app.ts, server.ts            Express app / local server (+ serves client/dist after build)
  config/env.ts                Zod-validated environment
  routes/api.ts                Endpoints, Multer upload limits, rate limits
  controllers/                 upload + generation (status, result, download, delete)
  services/ai/AIProvider.ts    Provider interface (add new providers here)
  services/ai/MeshyProvider.ts Meshy Image-to-3D + Multi-Image-to-3D adapter
  services/ai/TripoProvider.ts Tripo3D v3 adapter (upload, image/multiview-to-model, format conversion)
  services/store.ts            Temp store: local files or Netlify Blobs, 24h TTL
  middleware/                  anonymous session cookie, error handler
client/src/
  pages/Home.tsx               The single-page app
  components/                  UploadPanel, SettingsPanel, GenerationProgress, ModelViewer, DownloadPanel…
  hooks/useGeneration.ts       Upload → generate → poll → result state machine
netlify/functions/             api (Express) + cleanup (scheduled)
netlify/edge-functions/        asset-proxy (streams model files)
```

## 5. API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/config` | Provider capabilities (UI only shows supported settings) |
| POST | `/api/upload` | multipart `images` (1–4) + `views` JSON array. Validated & re-encoded with Sharp |
| POST | `/api/generate` | `{ uploadId, settings }` → `{ taskId }` |
| GET | `/api/generate/:taskId/status` | Real provider status / progress / queue position |
| GET | `/api/generate/:taskId/result` | Model + per-format files (only formats Meshy actually produced) |
| GET | `/api/generate/:taskId/download/:format` | Ownership check → redirect to the signed file |
| DELETE | `/api/generate/:taskId` | Cancels while queued (refunded by Meshy), or discards a finished model |

## 6. Security & cost controls

- API key only in server env; never sent to the browser.
- Anonymous session = random 256-bit id in an **HttpOnly, SameSite=Lax** cookie. Every task/upload is checked against it (other sessions get 404).
- File type checked by real content (Sharp), size limits, EXIF stripped, max 4 images.
- Rate limits per IP; daily generation limit per session and per IP (`MAX_GENERATIONS_PER_SESSION_PER_DAY`).
- Uploads are deleted as soon as Meshy has them; all records expire after `TEMP_TTL_HOURS`.
- Meshy 402 (credits), 429 (rate limit), 403 (moderation) and 401 (bad key) are shown as clear messages.

## 7. Honest behaviour

- Progress % is exactly what Meshy reports; otherwise an indeterminate indicator. Time estimate only appears once Meshy has reported ≥10% progress.
- Cancel is offered only while Meshy still has the task **queued** — Meshy has no way to stop a model that is already generating.
- STL is geometry only (no textures). OBJ is delivered as a .zip with `model.obj`, `model.mtl` and texture maps.
- Meshy's signed file links expire after a while — download soon after generating.

## 8. Notes

- Input photos are downscaled in the browser (max 2048 px, WebP) so uploads fit Netlify's ~6 MB function request limit.
- The hero artwork (`client/public/hero-bg.webp`) is the image you supplied. If you publish the site, make sure you have the rights to use it.
- Rate limiting is in-memory per function instance on Netlify; for heavy traffic, add Redis (Upstash) behind the `TempStore` interface and a shared rate-limit store.
