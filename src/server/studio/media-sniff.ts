import 'server-only';
import type { StudioAssetKind } from '@/lib/schemas/studio';

export interface DetectedMediaFormat {
  kind: StudioAssetKind;
  mimeType: string;
  ext: string;
}

/**
 * Sniffs PNG, JPEG, WebP, MP4, MOV, and WebM formats from file header magic bytes.
 */
export function detectMediaFormat(
  buffer: Buffer,
  declaredMime = '',
): DetectedMediaFormat | null {
  if (buffer.length >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { kind: 'image', mimeType: 'image/png', ext: 'png' };
    }
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { kind: 'image', mimeType: 'image/jpeg', ext: 'jpg' };
    }
    // WEBP: RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { kind: 'image', mimeType: 'image/webp', ext: 'webp' };
    }
  }

  // MP4 / MOV ISO BMFF: [4-byte size]['ftyp'][4-byte brand]
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    const normalizedMime = declaredMime.trim().toLowerCase();
    if (brand.startsWith('qt') || normalizedMime === 'video/quicktime') {
      return { kind: 'video', mimeType: 'video/quicktime', ext: 'mov' };
    }
    return { kind: 'video', mimeType: 'video/mp4', ext: 'mp4' };
  }

  // WebM (EBML header: 1A 45 DF A3)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { kind: 'video', mimeType: 'video/webm', ext: 'webm' };
  }

  return null;
}

export function isPngBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}
