import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { enqueueFileTask, writeJsonAtomic } from '@/server/fs/atomic-json-store';
import { getServerEnv } from './env';

export const settingsFileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  customCliPath: z.string().nullable().default(null),
});

export type DashboardSettings = z.infer<typeof settingsFileSchema>;

const DEFAULT_SETTINGS: DashboardSettings = {
  schemaVersion: 1,
  customCliPath: null,
};

function getSettingsFilePath(dataDir?: string): string {
  const resolvedDir = dataDir ?? getServerEnv().dataDir;
  return path.join(resolvedDir, 'settings.json');
}

export async function readSettings(dataDir?: string): Promise<DashboardSettings> {
  const filePath = getSettingsFilePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = settingsFileSchema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }
    return { ...DEFAULT_SETTINGS };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { ...DEFAULT_SETTINGS };
    }
    throw err;
  }
}

export async function writeSettings(
  next: Partial<Pick<DashboardSettings, 'customCliPath'>>,
  dataDir?: string,
): Promise<DashboardSettings> {
  const filePath = getSettingsFilePath(dataDir);
  return enqueueFileTask(filePath, async () => {
    const current = await readSettings(dataDir);
    const merged = settingsFileSchema.parse({
      schemaVersion: 1,
      customCliPath:
        next.customCliPath !== undefined
          ? next.customCliPath
          : current.customCliPath,
    });

    await writeJsonAtomic(filePath, merged, { mode: 0o600 });
    return merged;
  });
}
