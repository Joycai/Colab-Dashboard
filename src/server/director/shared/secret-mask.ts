import 'server-only';

/**
 * Masks a stored secret for UI display without leaking its middle characters.
 */
export function maskSecretValue(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••${value.slice(-2)}`;
}
