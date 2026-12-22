import 'server-only';
import { constants as fsConstants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type DiscoverySource = 'custom' | 'env' | 'path' | 'fallback';

export interface LocatedBinary {
  found: boolean;
  binaryPath: string | null;
  source: DiscoverySource | null;
  error?: string;
}

export interface LocateOptions {
  customCliPath?: string | null;
  envCliPath?: string | null;
  pathEnv?: string;
  homeDir?: string;
  extraFallbackDirs?: string[];
}

export async function validateExecutablePath(
  candidatePath: string,
): Promise<{ valid: true; normalizedPath: string } | { valid: false; reason: string }> {
  const trimmed = candidatePath.trim();
  if (!trimmed) {
    return { valid: false, reason: 'CLI 路径不能为空' };
  }
  if (/[\r\n\0]/.test(trimmed)) {
    return { valid: false, reason: 'CLI 路径包含非法控制字符' };
  }
  if (!path.isAbsolute(trimmed)) {
    return { valid: false, reason: '自定义 CLI 路径必须是绝对路径' };
  }

  const normalized = path.normalize(trimmed);

  try {
    const stat = await fs.stat(normalized);
    if (!stat.isFile()) {
      return { valid: false, reason: `目标路径不是常规文件：${normalized}` };
    }
    await fs.access(normalized, fsConstants.X_OK);
    return { valid: true, normalizedPath: normalized };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { valid: false, reason: `未找到指定可执行文件：${normalized}` };
    }
    if (code === 'EACCES') {
      return { valid: false, reason: `文件缺少可执行权限：${normalized}` };
    }
    return { valid: false, reason: `无法访问指定 CLI 路径：${normalized}` };
  }
}

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      return false;
    }
    await fs.access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function listMacPythonUserBins(homeDir: string): Promise<string[]> {
  const pyRoot = path.join(homeDir, 'Library', 'Python');
  try {
    const entries = await fs.readdir(pyRoot, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((ver) => path.join(pyRoot, ver, 'bin', 'colab'));
  } catch {
    return [];
  }
}

export async function locateColabBinary(
  options: LocateOptions = {},
): Promise<LocatedBinary> {
  const customCliPath = options.customCliPath?.trim() || null;
  if (customCliPath) {
    const check = await validateExecutablePath(customCliPath);
    if (!check.valid) {
      return {
        found: false,
        binaryPath: null,
        source: 'custom',
        error: `自定义 CLI 路径无效：${check.reason}`,
      };
    }
    return {
      found: true,
      binaryPath: check.normalizedPath,
      source: 'custom',
    };
  }

  const envCliPath = options.envCliPath?.trim() || null;
  if (envCliPath) {
    const check = await validateExecutablePath(envCliPath);
    if (!check.valid) {
      return {
        found: false,
        binaryPath: null,
        source: 'env',
        error: `环境变量 COLAB_CLI_PATH 无效：${check.reason}`,
      };
    }
    return {
      found: true,
      binaryPath: check.normalizedPath,
      source: 'env',
    };
  }

  const pathEnv = options.pathEnv ?? process.env.PATH ?? '';
  const pathDirs = pathEnv
    .split(path.delimiter)
    .map((dir) => dir.trim())
    .filter(Boolean);

  for (const dir of pathDirs) {
    const candidate = path.join(dir, 'colab');
    if (await isExecutableFile(candidate)) {
      return {
        found: true,
        binaryPath: path.normalize(candidate),
        source: 'path',
      };
    }
  }

  const homeDir = options.homeDir ?? os.homedir();
  const staticFallbacks = [
    ...(options.extraFallbackDirs ?? []).map((d) => path.join(d, 'colab')),
    path.join(homeDir, '.local', 'bin', 'colab'),
    '/opt/homebrew/bin/colab',
    '/usr/local/bin/colab',
    path.join(homeDir, 'miniconda3', 'bin', 'colab'),
    path.join(homeDir, 'anaconda3', 'bin', 'colab'),
    path.join(homeDir, 'miniforge3', 'bin', 'colab'),
    '/opt/miniconda3/bin/colab',
    path.join(homeDir, '.cargo', 'bin', 'colab'),
  ];

  const macPyBins = await listMacPythonUserBins(homeDir);
  for (const candidate of [...staticFallbacks, ...macPyBins]) {
    if (await isExecutableFile(candidate)) {
      return {
        found: true,
        binaryPath: path.normalize(candidate),
        source: 'fallback',
      };
    }
  }

  return {
    found: false,
    binaryPath: null,
    source: null,
    error: '未在 PATH 或常见安装目录找到可用的 colab CLI 可执行文件',
  };
}

export async function locateSshBinary(
  options: {
    pathEnv?: string;
    extraFallbackDirs?: string[];
  } = {},
): Promise<string> {
  const pathEnv = options.pathEnv ?? process.env.PATH ?? '';
  const pathDirs = pathEnv
    .split(path.delimiter)
    .map((dir) => dir.trim())
    .filter(Boolean);

  for (const dir of pathDirs) {
    const candidate = path.join(dir, 'ssh');
    if (await isExecutableFile(candidate)) {
      return path.normalize(candidate);
    }
  }

  const fallbackDirs = [
    ...(options.extraFallbackDirs ?? []),
    '/usr/bin',
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];

  for (const dir of fallbackDirs) {
    const candidate = path.join(dir, 'ssh');
    if (await isExecutableFile(candidate)) {
      return path.normalize(candidate);
    }
  }

  return 'ssh';
}
