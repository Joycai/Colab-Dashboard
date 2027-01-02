import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

interface FileQueueStore {
  queues: Map<string, Promise<unknown>>;
}

const globalForFileQueues = globalThis as typeof globalThis & {
  __colabDashboardFileQueues?: FileQueueStore;
};

function getFileQueueStore(): FileQueueStore {
  if (!globalForFileQueues.__colabDashboardFileQueues) {
    globalForFileQueues.__colabDashboardFileQueues = {
      queues: new Map(),
    };
  }
  return globalForFileQueues.__colabDashboardFileQueues;
}

/**
 * Serializes async read-modify-write operations targeting the same resolved
 * file path across Next.js HMR reloads and split route bundles.
 */
export function enqueueFileTask<T>(
  filePath: string,
  task: () => Promise<T>,
): Promise<T> {
  const key = path.resolve(filePath);
  const store = getFileQueueStore();
  const prev = store.queues.get(key) ?? Promise.resolve();
  const run = prev.then(task, task);
  const tail = run.catch(() => undefined);
  store.queues.set(key, tail);
  void tail.finally(() => {
    if (store.queues.get(key) === tail) {
      store.queues.delete(key);
    }
  });
  return run;
}

/**
 * Atomically writes a JSON file via a unique temporary sibling file + rename.
 */
export async function writeJsonAtomic(
  filePath: string,
  data: unknown,
  options: { mode?: number; spaces?: number } = {},
): Promise<void> {
  const resolvedPath = path.resolve(filePath);
  const dir = path.dirname(resolvedPath);
  await fs.mkdir(dir, { recursive: true });

  const baseName = path.basename(resolvedPath);
  const tmpPath = path.join(
    dir,
    `.${baseName}.${process.pid}.${randomUUID()}.tmp`,
  );
  const payload = `${JSON.stringify(data, null, options.spaces ?? 2)}\n`;

  try {
    await fs.writeFile(tmpPath, payload, {
      encoding: 'utf8',
      mode: options.mode ?? 0o600,
    });
    await fs.rename(tmpPath, resolvedPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

/**
 * Atomically writes arbitrary text/buffer content via temp file + rename.
 */
export async function writeFileAtomic(
  filePath: string,
  content: string | Buffer,
  options: { mode?: number } = {},
): Promise<void> {
  const resolvedPath = path.resolve(filePath);
  const dir = path.dirname(resolvedPath);
  await fs.mkdir(dir, { recursive: true });

  const baseName = path.basename(resolvedPath);
  const tmpPath = path.join(
    dir,
    `.${baseName}.${process.pid}.${randomUUID()}.tmp`,
  );

  try {
    if (typeof content === 'string') {
      await fs.writeFile(tmpPath, content, {
        encoding: 'utf8',
        mode: options.mode ?? 0o600,
      });
    } else {
      await fs.writeFile(tmpPath, content, {
        mode: options.mode ?? 0o600,
      });
    }
    await fs.rename(tmpPath, resolvedPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}
