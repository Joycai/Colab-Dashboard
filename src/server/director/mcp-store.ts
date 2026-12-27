import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  SECRET_KEEP_SENTINEL,
  type CreateMcpServerRequest,
  type MaskedKeyValue,
  type McpDiscoveredTool,
  type McpServerConfig,
  mcpServerConfigSchema,
  type PublicMcpServerConfig,
  type UpdateMcpServerRequest,
} from '@/lib/schemas/director';
import { getDirectorDataDir } from './project-store';

const mcpStoreFileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  servers: z.array(mcpServerConfigSchema).default([]),
});

function getMcpStorePath(dataDir?: string): string {
  return path.join(getDirectorDataDir(dataDir), 'mcp-servers.json');
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueTask<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

function maskSecretValue(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••${value.slice(-2)}`;
}

function toMaskedKeyValues(record: Record<string, string>): MaskedKeyValue[] {
  return Object.entries(record).map(([key, val]) => ({
    key,
    maskedValue: maskSecretValue(val),
    hasValue: val.length > 0,
  }));
}

export function toPublicMcpServer(
  server: McpServerConfig,
): PublicMcpServerConfig {
  const { env, headers, ...rest } = server;
  return {
    ...rest,
    envKeys: toMaskedKeyValues(env),
    headerKeys: toMaskedKeyValues(headers),
  };
}

function mergeSecretRecord(
  existing: Record<string, string>,
  incoming: Record<string, string> | undefined,
): Record<string, string> {
  if (!incoming) return { ...existing };
  const merged: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(incoming)) {
    const key = rawKey.trim();
    if (!key) continue;
    if (rawVal === SECRET_KEEP_SENTINEL) {
      if (key in existing) {
        merged[key] = existing[key];
      }
      continue;
    }
    if (rawVal === '') {
      // empty string removes the key
      continue;
    }
    merged[key] = rawVal;
  }
  return merged;
}

async function readStoreUnsafe(dataDir?: string): Promise<McpServerConfig[]> {
  const filePath = getMcpStorePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = mcpStoreFileSchema.safeParse(parsed);
    return validated.success ? validated.data.servers : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

async function writeStoreUnsafe(
  servers: McpServerConfig[],
  dataDir?: string,
): Promise<void> {
  const filePath = getMcpStorePath(dataDir);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const payload = mcpStoreFileSchema.parse({ schemaVersion: 1, servers });
  const tmpPath = path.join(dir, `.mcp-servers.${process.pid}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function listMcpServers(dataDir?: string): Promise<McpServerConfig[]> {
  return readStoreUnsafe(dataDir);
}

export async function listPublicMcpServers(
  dataDir?: string,
): Promise<PublicMcpServerConfig[]> {
  const servers = await readStoreUnsafe(dataDir);
  return servers.map(toPublicMcpServer);
}

export async function getMcpServerById(
  id: string,
  dataDir?: string,
): Promise<McpServerConfig | null> {
  const servers = await readStoreUnsafe(dataDir);
  return servers.find((s) => s.id === id) ?? null;
}

export async function createMcpServer(
  input: CreateMcpServerRequest,
  dataDir?: string,
): Promise<PublicMcpServerConfig> {
  const now = new Date().toISOString();
  const record: McpServerConfig = mcpServerConfigSchema.parse({
    id: randomUUID(),
    name: input.name,
    enabled: input.enabled,
    transport: input.transport,
    command: input.transport === 'stdio' ? input.command : undefined,
    args: input.transport === 'stdio' ? input.args : [],
    cwd: input.transport === 'stdio' && input.cwd ? input.cwd : undefined,
    env: input.transport === 'stdio' ? (input.env ?? {}) : {},
    url: input.transport !== 'stdio' ? input.url : undefined,
    headers: input.transport !== 'stdio' ? (input.headers ?? {}) : {},
    defaultOutputKind: input.defaultOutputKind,
    timeoutMs: input.timeoutMs,
    cachedTools: [],
    lastTestedAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  });

  await enqueueTask(async () => {
    const servers = await readStoreUnsafe(dataDir);
    servers.push(record);
    await writeStoreUnsafe(servers, dataDir);
  });

  return toPublicMcpServer(record);
}

export async function updateMcpServer(
  id: string,
  patch: UpdateMcpServerRequest,
  dataDir?: string,
): Promise<PublicMcpServerConfig | null> {
  return enqueueTask(async () => {
    const servers = await readStoreUnsafe(dataDir);
    const idx = servers.findIndex((s) => s.id === id);
    if (idx === -1) return null;

    const current = servers[idx];
    const nextTransport = patch.transport ?? current.transport;
    const updated: McpServerConfig = mcpServerConfigSchema.parse({
      ...current,
      ...patch,
      transport: nextTransport,
      command:
        nextTransport === 'stdio'
          ? (patch.command ?? current.command)
          : undefined,
      args: nextTransport === 'stdio' ? (patch.args ?? current.args) : [],
      cwd:
        nextTransport === 'stdio'
          ? (patch.cwd !== undefined ? patch.cwd || undefined : current.cwd)
          : undefined,
      env:
        nextTransport === 'stdio'
          ? mergeSecretRecord(current.env, patch.env)
          : {},
      url:
        nextTransport !== 'stdio' ? (patch.url ?? current.url) : undefined,
      headers:
        nextTransport !== 'stdio'
          ? mergeSecretRecord(current.headers, patch.headers)
          : {},
      updatedAt: new Date().toISOString(),
    });

    servers[idx] = updated;
    await writeStoreUnsafe(servers, dataDir);
    return toPublicMcpServer(updated);
  });
}

export async function deleteMcpServer(
  id: string,
  dataDir?: string,
): Promise<boolean> {
  return enqueueTask(async () => {
    const servers = await readStoreUnsafe(dataDir);
    const remaining = servers.filter((s) => s.id !== id);
    if (remaining.length === servers.length) return false;
    await writeStoreUnsafe(remaining, dataDir);
    return true;
  });
}

export async function updateMcpServerToolsCache(
  id: string,
  update: { tools?: McpDiscoveredTool[]; lastError?: string | null },
  dataDir?: string,
): Promise<PublicMcpServerConfig | null> {
  return enqueueTask(async () => {
    const servers = await readStoreUnsafe(dataDir);
    const idx = servers.findIndex((s) => s.id === id);
    if (idx === -1) return null;

    const current = servers[idx];
    const updated: McpServerConfig = {
      ...current,
      cachedTools: update.tools ?? current.cachedTools,
      lastTestedAt: new Date().toISOString(),
      lastError: update.lastError ?? null,
      updatedAt: new Date().toISOString(),
    };
    servers[idx] = updated;
    await writeStoreUnsafe(servers, dataDir);
    return toPublicMcpServer(updated);
  });
}
