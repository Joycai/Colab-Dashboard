import 'server-only';
import os from 'node:os';
import path from 'node:path';

export interface ServerEnv {
  colabCliPath: string | null;
  colabCliTimeoutMs: number;
  dataDir: string;
  host: string;
  port: number;
  cliMode: 'real' | 'mock';
  appMode: 'desktop' | 'web';
}

function parseTimeoutMs(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 30_000;
  }
  return Math.min(Math.max(parsed, 1_000), 120_000);
}

function parsePort(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 65535) {
    return 3000;
  }
  return parsed;
}

export function resolveDefaultDataDir(
  options: {
    env?: Partial<NodeJS.ProcessEnv>;
    platform?: NodeJS.Platform;
    homeDir?: string;
    cwd?: string;
  } = {},
): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();

  const rawDataDir = env.COLAB_DASHBOARD_DATA_DIR?.trim();
  if (rawDataDir) {
    return path.isAbsolute(rawDataDir)
      ? rawDataDir
      : path.resolve(cwd, rawDataDir);
  }

  const rawAppMode = env.COLAB_DASHBOARD_APP_MODE?.trim().toLowerCase();
  if (rawAppMode === 'desktop') {
    if (platform === 'darwin') {
      return path.join(
        homeDir,
        'Library',
        'Application Support',
        'colab-dashboard',
      );
    }
    if (platform === 'win32') {
      const appData =
        env.APPDATA?.trim() || path.join(homeDir, 'AppData', 'Roaming');
      return path.join(appData, 'colab-dashboard');
    }
    const xdgDataHome =
      env.XDG_DATA_HOME?.trim() || path.join(homeDir, '.local', 'share');
    return path.join(xdgDataHome, 'colab-dashboard');
  }

  return path.resolve(cwd, '.local-data');
}

export function getServerEnv(): ServerEnv {
  const rawCliPath = process.env.COLAB_CLI_PATH?.trim();
  const rawMode = process.env.COLAB_CLI_MODE?.trim().toLowerCase();
  const rawAppMode = process.env.COLAB_DASHBOARD_APP_MODE?.trim().toLowerCase();

  return {
    colabCliPath: rawCliPath ? rawCliPath : null,
    colabCliTimeoutMs: parseTimeoutMs(process.env.COLAB_CLI_TIMEOUT_MS),
    dataDir: resolveDefaultDataDir(),
    host: process.env.COLAB_DASHBOARD_HOST?.trim() || '127.0.0.1',
    port: parsePort(process.env.PORT),
    cliMode: rawMode === 'mock' ? 'mock' : 'real',
    appMode: rawAppMode === 'desktop' ? 'desktop' : 'web',
  };
}
