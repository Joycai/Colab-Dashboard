import 'server-only';
import path from 'node:path';

export interface ServerEnv {
  colabCliPath: string | null;
  colabCliTimeoutMs: number;
  dataDir: string;
  host: string;
  port: number;
  cliMode: 'real' | 'mock';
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

export function getServerEnv(): ServerEnv {
  const rawCliPath = process.env.COLAB_CLI_PATH?.trim();
  const rawDataDir = process.env.COLAB_DASHBOARD_DATA_DIR?.trim() || '.local-data';
  const rawMode = process.env.COLAB_CLI_MODE?.trim().toLowerCase();

  return {
    colabCliPath: rawCliPath ? rawCliPath : null,
    colabCliTimeoutMs: parseTimeoutMs(process.env.COLAB_CLI_TIMEOUT_MS),
    dataDir: path.isAbsolute(rawDataDir)
      ? rawDataDir
      : path.resolve(process.cwd(), rawDataDir),
    host: process.env.COLAB_DASHBOARD_HOST?.trim() || '127.0.0.1',
    port: parsePort(process.env.PORT),
    cliMode: rawMode === 'mock' ? 'mock' : 'real',
  };
}
