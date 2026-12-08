import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readSettings, writeSettings } from '@/server/config/settings-store';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('settings-store', () => {
  it('returns default settings when file does not exist yet', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-settings-'));
    tempDirs.push(dir);

    const settings = await readSettings(dir);
    expect(settings).toEqual({
      schemaVersion: 1,
      customCliPath: null,
    });
  });

  it('atomically writes settings.json with schemaVersion and leaves no temp files', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-settings-'));
    tempDirs.push(dir);

    const written = await writeSettings(
      { customCliPath: '/opt/homebrew/bin/colab' },
      dir,
    );
    expect(written).toEqual({
      schemaVersion: 1,
      customCliPath: '/opt/homebrew/bin/colab',
    });

    const reloaded = await readSettings(dir);
    expect(reloaded).toEqual(written);

    const files = await fs.readdir(dir);
    expect(files).toEqual(['settings.json']);
  });
});
