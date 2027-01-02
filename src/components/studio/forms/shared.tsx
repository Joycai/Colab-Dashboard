import { GPU_MODELS, type GpuModel } from '@/lib/schemas/common';
import type { StudioJobStatus } from '@/lib/schemas/studio';

export const STUDIO_MAX_SEED = 2_147_483_647;

export const ACTIVE_STUDIO_JOB_STATUSES: ReadonlySet<StudioJobStatus> = new Set([
  'queued',
  'uploading',
  'running',
  'downloading',
]);

/**
 * Normalizes an arbitrary GPU model label into the controlled `GpuModel` enum.
 */
export function normalizeGpuModel(
  gpuModel?: string | null,
  fallback: GpuModel = 'A100',
): GpuModel {
  const upper = (gpuModel ?? '').trim().toUpperCase();
  return (GPU_MODELS as readonly string[]).includes(upper)
    ? (upper as GpuModel)
    : fallback;
}
