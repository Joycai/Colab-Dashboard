import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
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

// Serialize concurrent writes to settings.json within this process.
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueSettingsTask<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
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
  return enqueueSettingsTask(async () => {
    const filePath = getSettingsFilePath(dataDir);
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });

    const current = await readSettings(dataDir);
    const merged = settingsFileSchema.parse({
      schemaVersion: 1,
      customCliPath:
        next.customCliPath !== undefined
          ? next.customCliPath
          : current.customCliPath,
    });

    const tmpPath = path.join(
      dir,
      `.settings.${process.pid}.${randomUUID()}.tmp`,
    );
    const payload = `${JSON.stringify(merged, null, 2)}\n`;

    try {
      await fs.writeFile(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }

    return merged;
  });
}
