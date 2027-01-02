'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Provides clipboard copy with key-scoped visual feedback and unmount-safe timer cleanup.
 */
export function useCopyFeedback(timeoutMs = 1_800) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyText = useCallback(
    async (key: string, text: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        if (timerRef.current) {
          clearTimeout(timerRef.current);
        }
        timerRef.current = setTimeout(() => {
          setCopiedKey((current) => (current === key ? null : current));
          timerRef.current = null;
        }, timeoutMs);
        return true;
      } catch {
        return false;
      }
    },
    [timeoutMs],
  );

  return { copiedKey, copyText };
}
