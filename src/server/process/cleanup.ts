import 'server-only';
import type { ChildProcess } from 'node:child_process';

const SHUTDOWN_SIGNAL_CODES: ReadonlyArray<
  readonly [signal: NodeJS.Signals, exitCode: number]
> = [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
];

interface ProcessCleanupStore {
  handlers: Map<string, () => void>;
  installed: boolean;
  hasRun: boolean;
  exitListener: (() => void) | null;
  signalListeners: Map<NodeJS.Signals, () => void>;
}

const globalForProcessCleanup = globalThis as typeof globalThis & {
  __colabDashboardProcessCleanup?: ProcessCleanupStore;
};

function getCleanupStore(): ProcessCleanupStore {
  if (!globalForProcessCleanup.__colabDashboardProcessCleanup) {
    globalForProcessCleanup.__colabDashboardProcessCleanup = {
      handlers: new Map(),
      installed: false,
      hasRun: false,
      exitListener: null,
      signalListeners: new Map(),
    };
  }
  return globalForProcessCleanup.__colabDashboardProcessCleanup;
}

export function terminateChildProcess(
  child: ChildProcess | null | undefined,
  options: { force?: boolean; graceMs?: number } = {},
): void {
  if (!child || child.exitCode !== null || child.signalCode != null) {
    return;
  }
  try {
    if (options.force) {
      child.kill('SIGKILL');
      return;
    }
    if (child.killed) {
      return;
    }
    child.kill('SIGTERM');
    const graceMs = options.graceMs ?? 2_000;
    const forceTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode == null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, graceMs);
    forceTimer.unref();
  } catch {
    // ignore
  }
}

export function runRegisteredCleanupHandlers(): void {
  const store = getCleanupStore();
  if (store.hasRun) {
    return;
  }
  store.hasRun = true;
  for (const handler of store.handlers.values()) {
    try {
      handler();
    } catch {
      // ignore cleanup errors during shutdown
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

    const exitListener = () => {
      runRegisteredCleanupHandlers();
    };
    store.exitListener = exitListener;
    process.once('exit', exitListener);

    for (const [signal, exitCode] of SHUTDOWN_SIGNAL_CODES) {
      const listener = () => {
        runRegisteredCleanupHandlers();
        process.exit(exitCode);
      };
      store.signalListeners.set(signal, listener);
      process.once(signal, listener);
    }
  }
}

export function resetProcessCleanupForTests(): void {
  const store = getCleanupStore();
  if (store.exitListener) {
    process.off('exit', store.exitListener);
    store.exitListener = null;
  }
  for (const [signal, listener] of store.signalListeners.entries()) {
    process.off(signal, listener);
  }
  store.signalListeners.clear();
  store.handlers.clear();
  store.installed = false;
  store.hasRun = false;
}
