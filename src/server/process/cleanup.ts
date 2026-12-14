import 'server-only';

interface ProcessCleanupStore {
  handlers: Map<string, () => void>;
  installed: boolean;
}

const globalForProcessCleanup = globalThis as typeof globalThis & {
  __colabDashboardProcessCleanup?: ProcessCleanupStore;
};

function getCleanupStore(): ProcessCleanupStore {
  if (!globalForProcessCleanup.__colabDashboardProcessCleanup) {
    globalForProcessCleanup.__colabDashboardProcessCleanup = {
      handlers: new Map(),
      installed: false,
    };
  }
  return globalForProcessCleanup.__colabDashboardProcessCleanup;
}

function runCleanupHandlers(): void {
  const store = getCleanupStore();
  for (const handler of store.handlers.values()) {
    try {
      handler();
    } catch {
      // ignore cleanup errors during process exit
    }
  }
}

export function registerProcessCleanup(
  key: string,
  handler: () => void,
): void {
  const store = getCleanupStore();
  store.handlers.set(key, handler);
  if (!store.installed) {
    store.installed = true;
    process.once('exit', runCleanupHandlers);
  }
}
