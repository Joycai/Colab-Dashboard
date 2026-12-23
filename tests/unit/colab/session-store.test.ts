import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ColabInstance } from '@/lib/schemas/instance';
import {
  registerAdoptedSessionEntry,
  removeSessionEntry,
} from '@/server/colab/session-store';

let tempDir: string;
let sessionsPath: string;

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-session-store-'));
  sessionsPath = path.join(tempDir, 'nested', 'sessions.json');
});

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('colab-cli session-store helper', () => {
  it('creates sessions.json with 0600 permissions, empty token/url, and deduplicates endpoints', async () => {
    const gpuInstance: ColabInstance = {
      sessionName: '?',
      endpoint: 'gpu-a100-s-usc1f0-abc123',
      status: 'running',
      acceleratorType: 'gpu',
      acceleratorModel: 'a100',
      highMem: true,
      machineShape: 'High-RAM',
      variant: 'GPU',
    };

    await registerAdoptedSessionEntry({
      sessionName: 'first-name',
      instance: gpuInstance,
      sessionsFilePath: sessionsPath,
    });

    const stat = await fs.stat(sessionsPath);
    expect(stat.mode & 0o777).toBe(0o600);

    const firstMap = JSON.parse(await fs.readFile(sessionsPath, 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    expect(firstMap['first-name']).toEqual({
      name: 'first-name',
      token: '',
      url: '',
      endpoint: 'gpu-a100-s-usc1f0-abc123',
      token_expires_at: null,
      variant: 'GPU',
      accelerator: 'A100',
      machine_shape: 'HIGH_RAM',
      kernel_id: null,
      session_id: null,
      last_execution: null,
      running: null,
    });

    // Re-register same endpoint under a new name -> old key removed
    await registerAdoptedSessionEntry({
      sessionName: 'renamed-a100',
      instance: gpuInstance,
      sessionsFilePath: sessionsPath,
    });

    const secondMap = JSON.parse(await fs.readFile(sessionsPath, 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    expect(secondMap['first-name']).toBeUndefined();
    expect(secondMap['renamed-a100']?.endpoint).toBe(gpuInstance.endpoint);
  });

  it('maps CPU and TPU entries and supports removeSessionEntry', async () => {
    await registerAdoptedSessionEntry({
      sessionName: 'web-cpu',
      instance: {
        sessionName: '?',
        endpoint: 'm-s-cpu-001',
        status: 'running',
        acceleratorType: 'cpu',
        acceleratorModel: null,
        highMem: false,
        machineShape: 'Standard',
        variant: 'DEFAULT',
      },
      sessionsFilePath: sessionsPath,
    });

    await registerAdoptedSessionEntry({
      sessionName: 'web-tpu',
      instance: {
        sessionName: '?',
        endpoint: 'tpu-v5e1-002',
        status: 'running',
        acceleratorType: 'tpu',
        acceleratorModel: 'v5e1',
        highMem: false,
        machineShape: 'Standard',
        variant: 'TPU',
      },
      sessionsFilePath: sessionsPath,
    });

    let data = JSON.parse(await fs.readFile(sessionsPath, 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    expect(data['web-cpu']).toMatchObject({
      variant: 'DEFAULT',
      accelerator: 'NONE',
      machine_shape: 'STANDARD',
    });
    expect(data['web-tpu']).toMatchObject({
      variant: 'TPU',
      accelerator: 'V5E1',
      machine_shape: 'STANDARD',
    });

    await removeSessionEntry('web-cpu', sessionsPath);
    data = JSON.parse(await fs.readFile(sessionsPath, 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    expect(data['web-cpu']).toBeUndefined();
    expect(data['web-tpu']).toBeDefined();
  });

  it('throws CLI_EXEC_ERROR if existing sessions.json is corrupted', async () => {
    await fs.mkdir(path.dirname(sessionsPath), { recursive: true });
    await fs.writeFile(sessionsPath, '{not-json', 'utf8');

    await expect(
      registerAdoptedSessionEntry({
        sessionName: 'bad-file-test',
        instance: {
          sessionName: '?',
          endpoint: 'm-s-bad-01',
          status: 'running',
          acceleratorType: 'cpu',
          acceleratorModel: null,
          highMem: false,
          machineShape: 'Standard',
          variant: 'DEFAULT',
        },
        sessionsFilePath: sessionsPath,
      }),
    ).rejects.toThrow(/sessions\.json/);
  });
});
