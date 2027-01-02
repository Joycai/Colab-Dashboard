'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import type { PublicStudioAsset } from '@/lib/schemas/studio';

export interface CropSourceBase {
  url: string;
  filename: string;
  revokeOnClose: boolean;
}

/**
 * Manages a local/remote crop source URL with guaranteed cleanup:
 * revokes the previous `revokeOnClose` Blob URL before replacing it AND on unmount.
 */
export function useStudioCropper<T extends CropSourceBase>() {
  const [cropSource, setCropSourceState] = useState<T | null>(null);
  const currentRef = useRef<T | null>(null);

  const revokeIfOwned = useCallback((source: T | null) => {
    if (source?.revokeOnClose) {
      URL.revokeObjectURL(source.url);
    }
  }, []);

  const setCropSource = useCallback(
    (next: T | null) => {
      if (currentRef.current && currentRef.current.url !== next?.url) {
        revokeIfOwned(currentRef.current);
      }
      currentRef.current = next;
      setCropSourceState(next);
    },
    [revokeIfOwned],
  );

  const closeCropper = useCallback(() => {
    setCropSource(null);
  }, [setCropSource]);

  useEffect(() => {
    return () => {
      revokeIfOwned(currentRef.current);
      currentRef.current = null;
    };
  }, [revokeIfOwned]);

  return {
    cropSource,
    setCropSource,
    closeCropper,
  };
}

/**
 * Uploads a cropped or selected Blob to `/api/studio/uploads`.
 */
export async function uploadStudioBlobAsAsset(
  blob: Blob,
  filename: string,
  meta?: { width?: number; height?: number; durationSec?: number },
): Promise<PublicStudioAsset> {
  const form = new FormData();
  form.append('file', blob, filename);
  if (meta?.width && meta.width > 0) {
    form.append('width', String(meta.width));
  }
  if (meta?.height && meta.height > 0) {
    form.append('height', String(meta.height));
  }
  if (meta?.durationSec !== undefined && meta.durationSec >= 0) {
    form.append('durationSec', String(meta.durationSec));
  }
  return apiRequest<PublicStudioAsset>('/api/studio/uploads', {
    method: 'POST',
    body: form,
  });
}
