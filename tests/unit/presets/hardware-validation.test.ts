import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPreset, updatePreset } from '@/server/presets/store';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('preset hardware validation regressions', () => {
  it('rejects arbitrary acceleratorModel when PATCH omits acceleratorType', async () => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-preset-hw-'));
    tempDirs.push(dataDir);

    const created = await createPreset(
      {
        name: 'GPU Test',
        description: '',
        acceleratorType: 'gpu',
        acceleratorModel: 'L4',
        highMem: false,
        pinned: false,
        deployment: undefined,
      },
      dataDir,
    );

    await expect(
      updatePreset(
        created.id,
        { acceleratorModel: '--arbitrary-flag' },
        dataDir,
      ),
    ).rejects.toThrow();

    await expect(
      updatePreset(created.id, { acceleratorModel: 'A100' }, dataDir),
    ).resolves.toMatchObject({ acceleratorModel: 'A100' });
  });
});
