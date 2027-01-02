import type { ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  registerProcessCleanup,
  resetProcessCleanupForTests,
  runRegisteredCleanupHandlers,
  terminateChildProcess,
} from '@/server/process/cleanup';

afterEach(() => {
  resetProcessCleanupForTests();
  vi.useRealTimers();
});

describe('process cleanup manager', () => {
  it('deduplicates handlers by key and isolates errors', () => {
    const calls: string[] = [];
    registerProcessCleanup('first', () => calls.push('old'));
    registerProcessCleanup('first', () => calls.push('new'));
    registerProcessCleanup('boom', () => {
      throw new Error('cleanup failure');
    });
    registerProcessCleanup('after', () => calls.push('after'));

    runRegisteredCleanupHandlers();
    expect(calls).toEqual(['new', 'after']);

    // Idempotent: subsequent calls do not re-run handlers
    runRegisteredCleanupHandlers();
    expect(calls).toEqual(['new', 'after']);
  });

  it('sends SIGTERM and escalates to SIGKILL when child does not exit', () => {
    vi.useFakeTimers();
    const kill = vi.fn().mockReturnValue(true);
    const fakeChild = {
      killed: false,
      exitCode: null,
      kill,
    } as unknown as ChildProcess;

    terminateChildProcess(fakeChild, { graceMs: 1_500 });
    expect(kill).toHaveBeenCalledTimes(1);
    expect(kill).toHaveBeenCalledWith('SIGTERM');

    vi.advanceTimersByTime(1_500);
    expect(kill).toHaveBeenCalledTimes(2);
    expect(kill).toHaveBeenLastCalledWith('SIGKILL');
  });

  it('skips already exited or killed processes and supports force kill', () => {
    const kill = vi.fn().mockReturnValue(true);
    terminateChildProcess({
      killed: true,
      exitCode: null,
      kill,
    } as unknown as ChildProcess);
    terminateChildProcess({
      killed: false,
      exitCode: 0,
      kill,
    } as unknown as ChildProcess);
    expect(kill).not.toHaveBeenCalled();

    terminateChildProcess(
      {
        killed: false,
        exitCode: null,
        kill,
      } as unknown as ChildProcess,
      { force: true },
    );
    expect(kill).toHaveBeenCalledTimes(1);
    expect(kill).toHaveBeenCalledWith('SIGKILL');

    // Force kill must still escalate when SIGTERM was already sent (killed: true)
    // but the child has not exited yet (exitCode: null).
    terminateChildProcess(
      {
        killed: true,
        exitCode: null,
        signalCode: null,
        kill,
      } as unknown as ChildProcess,
      { force: true },
    );
    expect(kill).toHaveBeenCalledTimes(2);
    expect(kill).toHaveBeenLastCalledWith('SIGKILL');
  });
});
