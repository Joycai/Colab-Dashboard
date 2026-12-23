import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ColabInstance } from '@/lib/schemas/instance';
import { ColabAdapterError } from './errors';

interface ColabCliSessionEntry {
  name: string;
  token: string;
  url: string;
  endpoint: string;
  token_expires_at: string | null;
  variant: 'DEFAULT' | 'GPU' | 'TPU';
  accelerator: string;
  machine_shape: 'STANDARD' | 'HIGH_RAM';
  kernel_id: string | null;
  session_id: string | null;
  last_execution: [string, string | null, string] | null;
  running: string | null;
}

export function resolveColabCliSessionsPath(): string {
  const override = process.env.COLAB_CLI_SESSIONS_PATH?.trim();
  if (override) {
    return override;
  }
  return path.join(os.homedir(), '.config', 'colab-cli', 'sessions.json');
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readSessionsMap(
  filePath: string,
): Promise<Record<string, unknown>> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '读取本地 colab-cli sessions.json 失败',
      { cause: err },
    );
  }

  if (!raw.trim()) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '本地 colab-cli sessions.json 格式异常，无法写入接管记录',
      { cause: err },
    );
  }

  if (!isPlainRecord(parsed)) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '本地 colab-cli sessions.json 格式异常，无法写入接管记录',
    );
  }

  return parsed;
}

async function writeSessionsMapAtomic(
  filePath: string,
  data: Record<string, unknown>,
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const tmpPath = path.join(
    dir,
    `${path.basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  try {
    await fs.writeFile(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(tmpPath, 0o600);
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '写入本地 colab-cli sessions.json 失败',
      { cause: err },
    );
  }
}

function mapVariant(instance: ColabInstance): 'DEFAULT' | 'GPU' | 'TPU' {
  if (instance.acceleratorType === 'gpu') return 'GPU';
  if (instance.acceleratorType === 'tpu') return 'TPU';
  return 'DEFAULT';
}

function mapAccelerator(instance: ColabInstance): string {
  if (instance.acceleratorType === 'cpu') return 'NONE';
  return instance.acceleratorModel?.trim().toUpperCase() || 'NONE';
}

export async function registerAdoptedSessionEntry(params: {
  sessionName: string;
  instance: ColabInstance;
  sessionsFilePath?: string;
}): Promise<void> {
  const filePath = params.sessionsFilePath ?? resolveColabCliSessionsPath();
  const sessions = await readSessionsMap(filePath);

  for (const [key, value] of Object.entries(sessions)) {
    if (
      key !== params.sessionName &&
      isPlainRecord(value) &&
      value.endpoint === params.instance.endpoint
    ) {
      delete sessions[key];
    }
  }

  const entry: ColabCliSessionEntry = {
    name: params.sessionName,
    token: '',
    url: '',
    endpoint: params.instance.endpoint,
    token_expires_at: null,
    variant: mapVariant(params.instance),
    accelerator: mapAccelerator(params.instance),
    machine_shape: params.instance.highMem ? 'HIGH_RAM' : 'STANDARD',
    kernel_id: null,
    session_id: null,
    last_execution: null,
    running: null,
  };

  sessions[params.sessionName] = entry;
  await writeSessionsMapAtomic(filePath, sessions);
}

export async function removeSessionEntry(
  sessionName: string,
  sessionsFilePath?: string,
): Promise<void> {
  const filePath = sessionsFilePath ?? resolveColabCliSessionsPath();
  let sessions: Record<string, unknown>;
  try {
    sessions = await readSessionsMap(filePath);
  } catch {
    return;
  }

  if (!(sessionName in sessions)) {
    return;
  }

  delete sessions[sessionName];
  await writeSessionsMapAtomic(filePath, sessions);
}
