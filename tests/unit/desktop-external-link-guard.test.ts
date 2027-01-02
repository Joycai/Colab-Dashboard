import { describe, expect, it } from 'vitest';
import { validateClientExternalUrl } from '@/lib/desktop-external-link';

describe('desktop-external-link validation regressions', () => {
  it('rejects relative paths and non-http(s) schemes', () => {
    expect(() => validateClientExternalUrl('/instances')).toThrow();
    expect(() => validateClientExternalUrl('javascript:alert(1)')).toThrow();
    expect(() => validateClientExternalUrl('file:///etc/passwd')).toThrow();
    expect(validateClientExternalUrl('https://colab.research.google.com/signup')).toBe(
      'https://colab.research.google.com/signup',
    );
  });
});
