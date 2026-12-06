export type ModelFormat = 'glb' | 'obj' | 'fbx' | 'stl';
export const ALL_FORMATS: ModelFormat[] = ['glb', 'obj', 'fbx', 'stl'];

export type GeometryQuality = 'standard' | 'high' | 'ultra';
export type TextureResolution = '2k' | '4k' | '8k';
export type PolygonDensity = 'low' | 'medium' | 'high';

export interface GenerationSettings {
  geometryQuality: GeometryQuality;
  texture: boolean;
  textureResolution: TextureResolution;
  pbr: boolean;
  polygonDensity: PolygonDensity;
  formats: ModelFormat[];
}

/** What the provider supports — the UI renders only these options. */
export interface ProviderCapabilities {
  name: string;
  maxImages: number;
  geometryQuality: GeometryQuality[];
  textureResolution: TextureResolution[];
  polygonDensity: PolygonDensity[];
  pbr: boolean;
  formats: ModelFormat[];
  /** Task statuses in which the provider accepts cancellation. */
  cancellableStatuses: TaskStatus[];
  defaults: GenerationSettings;
  /** Optional display names for option values (e.g. Tripo texture quality tiers). */
  labels?: Record<string, string>;
  /** Optional hint shown next to the output format picker. */
  formatsNote?: string;
  /** false when texturing can't be switched off (the toggle is hidden). */
  textureToggle?: boolean;
}

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';

export interface ProviderTask {
  status: TaskStatus;
  /** 0–100 as reported by the provider, or null when the provider gives none. */
  progress: number | null;
  queuePosition: number | null;
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
  modelUrls: Partial<Record<ModelFormat | 'mtl', string>>;
  textureUrls: Record<string, string>[];
  thumbnailUrl: string | null;
  /** Set while the model exists but extra download formats are still being produced. */
  converting?: boolean;
  /** The browser must hold this event stream open while the job runs (Hugging Face Spaces), then report back. */
  clientStream?: { url: string };
}

export interface ReferenceImage {
  view: string;
  dataUri: string;
}

export class ProviderError extends Error {
  constructor(message: string, public status: number, public code: string) {
    super(message);
  }
}

export interface AIProvider {
  readonly capabilities: ProviderCapabilities;
  isConfigured(): boolean;
  /** Images are ordered; images[0] is the front reference. Returns the provider task id. */
  createTask(images: ReferenceImage[], settings: GenerationSettings): Promise<{ providerTaskId: string; kind: string }>;
  getTask(providerTaskId: string, kind: string): Promise<ProviderTask>;
  cancelTask(providerTaskId: string, kind: string): Promise<void>;
  /** For clientStream providers: the browser reports the finished job's file URL or error. */
  reportResult?(providerTaskId: string, result: { modelUrl?: string; error?: string }): Promise<void>;
}
