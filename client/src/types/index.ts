export type View = 'front' | 'back' | 'left' | 'right' | 'top';
export const VIEWS: View[] = ['front', 'back', 'left', 'right', 'top'];

export type ModelFormat = 'glb' | 'obj' | 'fbx' | 'stl';
export type GeometryQuality = 'standard' | 'high' | 'ultra';
export type TextureResolution = '2k' | '4k' | '8k';
export type PolygonDensity = 'low' | 'medium' | 'high';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';

export interface GenerationSettings {
  geometryQuality: GeometryQuality;
  texture: boolean;
  textureResolution: TextureResolution;
  pbr: boolean;
  polygonDensity: PolygonDensity;
  formats: ModelFormat[];
}

export interface ProviderCapabilities {
  name: string;
  maxImages: number;
  geometryQuality: GeometryQuality[];
  textureResolution: TextureResolution[];
  polygonDensity: PolygonDensity[];
  pbr: boolean;
  formats: ModelFormat[];
  cancellableStatuses: TaskStatus[];
  defaults: GenerationSettings;
  labels?: Record<string, string>;
  formatsNote?: string;
  textureToggle?: boolean;
}

export interface AppConfig {
  provider: ProviderCapabilities;
  configured: boolean;
  maxFileSizeMb: number;
}

export interface RefImage {
  id: string;
  file: File;
  previewUrl: string;
  view: View;
}

export interface TaskStatusResponse {
  status: TaskStatus;
  stage: 'queued' | 'generating' | 'converting' | 'ready' | 'failed' | 'cancelled';
  progress: number | null;
  queuePosition: number | null;
  startedAt: number | null;
  error: string | null;
  cancellable: boolean;
  mode: string;
  /** Set by the free Hugging Face provider: the browser must hold this event stream open while the job runs. */
  clientStream: { url: string } | null;
}

export interface ResultFile {
  format: ModelFormat;
  downloadUrl: string;
  assetUrl: string;
  ext: string;
  bundle?: { name: string; url: string; map?: string }[];
}

export interface TaskResult {
  taskId: string;
  modelUrl: string;
  thumbnailUrl: string | null;
  files: ResultFile[];
}
