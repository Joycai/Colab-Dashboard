import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SECRET_KEEP_SENTINEL } from '@/lib/schemas/director';
import {
  createMcpServer,
  deleteMcpServer,
  getMcpServerById,
  listPublicMcpServers,
  updateMcpServer,
} from '@/server/director/mcp-store';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'director-mcp-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});

describe('director mcp-store', () => {
  it('stores MCP configs with 0600 permissions, masks secrets, and preserves kept keys', async () => {
    const dataDir = await makeTempDir();

    const created = await createMcpServer(
      {
        name: 'Nano Banana Image MCP',
        enabled: true,
        transport: 'streamable-http',
        args: [],
        url: 'https://example.com/mcp',
        headers: {
          Authorization: 'Bearer sk-super-secret-value-123456',
        },
        defaultOutputKind: 'image',
        timeoutMs: 120_000,
      },
      dataDir,
    );

    expect(created.headerKeys).toHaveLength(1);
    expect(created.headerKeys[0].key).toBe('Authorization');
    expect(created.headerKeys[0].maskedValue).not.toContain('super-secret');

    const storeFile = path.join(dataDir, 'director', 'mcp-servers.json');
    const stat = await fs.stat(storeFile);
    expect(stat.mode & 0o777).toBe(0o600);

    // Partial update keeping secret via sentinel
    const updated = await updateMcpServer(
      created.id,
      {
        name: 'Nano Banana Renamed',
        headers: { Authorization: SECRET_KEEP_SENTINEL },
      },
      dataDir,
    );
    expect(updated?.name).toBe('Nano Banana Renamed');

    const raw = await getMcpServerById(created.id, dataDir);
    expect(raw?.headers.Authorization).toBe('Bearer sk-super-secret-value-123456');

    const listed = await listPublicMcpServers(dataDir);
    expect(listed).toHaveLength(1);

    const deleted = await deleteMcpServer(created.id, dataDir);
    expect(deleted).toBe(true);
    expect(await listPublicMcpServers(dataDir)).toHaveLength(0);
  });
});
