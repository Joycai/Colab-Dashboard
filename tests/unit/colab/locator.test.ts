import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  locateColabBinary,
  locateSshBinary,
  validateExecutablePath,
} from '@/server/colab/locator';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-locator-test-'));
  tempDirs.push(dir);
  return dir;
}

async function createFakeExecutable(filePath: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, '#!/bin/sh\necho "Version: 0.8.1"\n', {
    mode: 0o755,
  });
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('colab binary locator', () => {
  it('prioritizes custom path over env, PATH, and fallback', async () => {
    const root = await makeTempDir();
    const customBin = path.join(root, 'custom', 'colab');
    const envBin = path.join(root, 'env', 'colab');
    const pathDir = path.join(root, 'pathbin');
    const pathBin = path.join(pathDir, 'colab');

    await createFakeExecutable(customBin);
    await createFakeExecutable(envBin);
    await createFakeExecutable(pathBin);

    const located = await locateColabBinary({
      customCliPath: customBin,
      envCliPath: envBin,
      pathEnv: pathDir,
      homeDir: root,
    });

    expect(located).toEqual({
      found: true,
      binaryPath: customBin,
      source: 'custom',
    });
  });

  it('returns explicit error when customCliPath is invalid instead of silently falling back', async () => {
    const root = await makeTempDir();
    const pathDir = path.join(root, 'pathbin');
    await createFakeExecutable(path.join(pathDir, 'colab'));

    const located = await locateColabBinary({
      customCliPath: path.join(root, 'missing-colab'),
      pathEnv: pathDir,
      homeDir: root,
    });

    expect(located.found).toBe(false);
    expect(located.source).toBe('custom');
    expect(located.error).toContain('自定义 CLI 路径无效');
  });

  it('discovers binary in PATH and fallback home directories', async () => {
    const root = await makeTempDir();
    const fallbackBin = path.join(root, 'miniconda3', 'bin', 'colab');
    await createFakeExecutable(fallbackBin);

    const located = await locateColabBinary({
      pathEnv: path.join(root, 'empty-path'),
      homeDir: root,
    });

    expect(located.found).toBe(true);
    expect(located.source).toBe('fallback');
    expect(located.binaryPath).toBe(fallbackBin);
  });

  it('rejects relative paths, directories, and non-executable files', async () => {
    const root = await makeTempDir();
    const nonExec = path.join(root, 'plain-file');
    await fs.writeFile(nonExec, 'hello', { mode: 0o644 });

    expect(await validateExecutablePath('relative/colab')).toMatchObject({
      valid: false,
    });
    expect(await validateExecutablePath(root)).toMatchObject({
      valid: false,
    });
    expect(await validateExecutablePath(nonExec)).toMatchObject({
      valid: false,
    });
    expect(await validateExecutablePath('/tmp/bad\npath')).toMatchObject({
      valid: false,
    });
  });

  it('discovers ssh binary in PATH and extraFallbackDirs', async () => {
    const root = await makeTempDir();
    const pathDir = path.join(root, 'ssh-path');
    const pathSsh = path.join(pathDir, 'ssh');
    await createFakeExecutable(pathSsh);

    expect(await locateSshBinary({ pathEnv: pathDir })).toBe(pathSsh);

    const fallbackDir = path.join(root, 'ssh-fallback');
    const fallbackSsh = path.join(fallbackDir, 'ssh');
    await createFakeExecutable(fallbackSsh);

    expect(
      await locateSshBinary({
        pathEnv: path.join(root, 'empty'),
        extraFallbackDirs: [fallbackDir],
      }),
    ).toBe(fallbackSsh);
  });
});
