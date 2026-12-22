import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveDefaultDataDir } from '@/server/config/env';

describe('resolveDefaultDataDir', () => {
  it('prefers explicit COLAB_DASHBOARD_DATA_DIR over app mode', () => {
    expect(
      resolveDefaultDataDir({
        env: {
          COLAB_DASHBOARD_DATA_DIR: '/custom/data',
          COLAB_DASHBOARD_APP_MODE: 'desktop',
        },
        platform: 'darwin',
        homeDir: '/Users/alice',
        cwd: '/app',
      }),
    ).toBe('/custom/data');

    expect(
      resolveDefaultDataDir({
        env: {
          COLAB_DASHBOARD_DATA_DIR: 'rel-data',
        },
        cwd: '/app',
      }),
    ).toBe(path.resolve('/app', 'rel-data'));
  });

  it('uses platform AppData directories in desktop mode', () => {
    expect(
      resolveDefaultDataDir({
        env: { COLAB_DASHBOARD_APP_MODE: 'desktop' },
        platform: 'darwin',
        homeDir: '/Users/alice',
      }),
    ).toBe('/Users/alice/Library/Application Support/colab-dashboard');

    expect(
      resolveDefaultDataDir({
        env: {
          COLAB_DASHBOARD_APP_MODE: 'desktop',
          APPDATA: 'C:\\Users\\alice\\AppData\\Roaming',
        },
        platform: 'win32',
        homeDir: 'C:\\Users\\alice',
      }),
    ).toBe(
      path.join('C:\\Users\\alice\\AppData\\Roaming', 'colab-dashboard'),
    );

    expect(
      resolveDefaultDataDir({
        env: {
          COLAB_DASHBOARD_APP_MODE: 'desktop',
          XDG_DATA_HOME: '/home/alice/.xdg-data',
        },
        platform: 'linux',
        homeDir: '/home/alice',
      }),
    ).toBe('/home/alice/.xdg-data/colab-dashboard');

    expect(
      resolveDefaultDataDir({
        env: { COLAB_DASHBOARD_APP_MODE: 'desktop' },
        platform: 'linux',
        homeDir: '/home/alice',
      }),
    ).toBe('/home/alice/.local/share/colab-dashboard');
  });

  it('defaults to .local-data relative to cwd in web mode', () => {
    expect(
      resolveDefaultDataDir({
        env: {},
        platform: 'darwin',
        homeDir: '/Users/alice',
        cwd: '/repo',
      }),
    ).toBe(path.resolve('/repo', '.local-data'));
  });
});
