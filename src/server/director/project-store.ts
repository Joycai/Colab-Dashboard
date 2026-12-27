import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  type BlenderCameraNote,
  blenderCameraNoteSchema,
  type DirectorProjectSummary,
  type DirectorShotItem,
  directorShotItemSchema,
  type DirectorWorkspaceState,
  directorWorkspaceStateSchema,
} from '@/lib/schemas/director';
import { ColabAdapterError } from '@/server/colab/errors';
import { getServerEnv } from '@/server/config/env';

const projectStateFileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  shots: z.array(directorShotItemSchema).default([]),
  customCameras: z.array(blenderCameraNoteSchema).default([]),
  updatedAt: z.string().default(''),
});

export type DirectorProjectStateFile = z.infer<typeof projectStateFileSchema>;

const PROJECT_ID_REGEX = /^[a-f0-9]{16}$/;

export function getDirectorDataDir(dataDir?: string): string {
  const resolved = dataDir ?? getServerEnv().dataDir;
  return path.resolve(resolved, 'director');
}

export function getGlbCacheDir(dataDir?: string): string {
  return path.join(getDirectorDataDir(dataDir), 'glb-cache');
}

function getWorkspaceFilePath(dataDir?: string): string {
  return path.join(getDirectorDataDir(dataDir), 'workspace.json');
}

function getProjectStateFilePath(projectId: string, dataDir?: string): string {
  return path.join(getDirectorDataDir(dataDir), 'projects', `${projectId}.json`);
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueTask<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export function computeProjectId(realRootPath: string): string {
  return createHash('sha256').update(realRootPath).digest('hex').slice(0, 16);
}

async function checkDirExists(dirPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export async function readWorkspaceState(
  dataDir?: string,
): Promise<DirectorWorkspaceState> {
  const filePath = getWorkspaceFilePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = directorWorkspaceStateSchema.safeParse(parsed);
    if (!validated.success) {
      return { activeProjectId: null, recentProjects: [] };
    }
    const hydrated = await Promise.all(
      validated.data.recentProjects.map(async (proj) => ({
        ...proj,
        exists: await checkDirExists(proj.rootPath),
      })),
    );
    return {
      activeProjectId: validated.data.activeProjectId,
      recentProjects: hydrated,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { activeProjectId: null, recentProjects: [] };
    }
    throw err;
  }
}

export async function openProjectDirectory(
  rawPath: string,
  dataDir?: string,
): Promise<DirectorProjectSummary> {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new ColabAdapterError('INVALID_INPUT', '请输入有效的视频项目目录路径');
  }

  let realPath: string;
  try {
    realPath = await fs.realpath(trimmed);
  } catch {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `目录不存在或无权访问：${trimmed}`,
    );
  }

  const stat = await fs.stat(realPath);
  if (!stat.isDirectory()) {
    throw new ColabAdapterError('INVALID_INPUT', '所选路径不是一个文件夹');
  }

  const projectId = computeProjectId(realPath);
  const name = path.basename(realPath) || realPath;
  const now = new Date().toISOString();
  const summary: DirectorProjectSummary = {
    id: projectId,
    name,
    rootPath: realPath,
    lastOpenedAt: now,
    exists: true,
  };

  await enqueueTask(async () => {
    const current = await readWorkspaceState(dataDir);
    const others = current.recentProjects.filter((p) => p.id !== projectId);
    const next: DirectorWorkspaceState = {
      activeProjectId: projectId,
      recentProjects: [summary, ...others].slice(0, 20),
    };
    await atomicWriteJson(getWorkspaceFilePath(dataDir), next);
  });

  return summary;
}

export async function getRegisteredProject(
  projectId: string,
  dataDir?: string,
): Promise<DirectorProjectSummary | null> {
  if (!PROJECT_ID_REGEX.test(projectId)) {
    return null;
  }
  const ws = await readWorkspaceState(dataDir);
  return ws.recentProjects.find((p) => p.id === projectId) ?? null;
}

export async function resolveProjectRoot(
  projectId: string,
  dataDir?: string,
): Promise<string> {
  const proj = await getRegisteredProject(projectId, dataDir);
  if (!proj) {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '未找到已打开的视频项目');
  }
  try {
    const real = await fs.realpath(proj.rootPath);
    const stat = await fs.stat(real);
    if (!stat.isDirectory()) {
      throw new ColabAdapterError('INVALID_INPUT', '项目路径已不是有效目录');
    }
    return real;
  } catch (err) {
    if (err instanceof ColabAdapterError) throw err;
    throw new ColabAdapterError(
      'SESSION_NOT_FOUND',
      `项目目录无法访问：${proj.rootPath}`,
    );
  }
}

export async function forgetProject(
  projectId: string,
  dataDir?: string,
): Promise<boolean> {
  if (!PROJECT_ID_REGEX.test(projectId)) {
    return false;
  }
  return enqueueTask(async () => {
    const current = await readWorkspaceState(dataDir);
    const remaining = current.recentProjects.filter((p) => p.id !== projectId);
    if (remaining.length === current.recentProjects.length) {
      return false;
    }
    const next: DirectorWorkspaceState = {
      activeProjectId:
        current.activeProjectId === projectId
          ? (remaining[0]?.id ?? null)
          : current.activeProjectId,
      recentProjects: remaining,
    };
    await atomicWriteJson(getWorkspaceFilePath(dataDir), next);
    return true;
  });
}

/**
 * Strictly confines any relative project path inside `projectRoot`.
 * Rejects absolute paths, `..` traversal, and symlink escapes.
 */
export function resolveSafeProjectPath(
  projectRoot: string,
  relPath: string,
): string {
  const normalizedInput = relPath.replace(/\\/g, '/').trim();
  if (!normalizedInput) {
    throw new ColabAdapterError('INVALID_INPUT', '相对路径不能为空');
  }
  if (normalizedInput.startsWith('/') || /^[a-zA-Z]:/.test(normalizedInput)) {
    throw new ColabAdapterError('INVALID_INPUT', '仅允许使用项目内相对路径');
  }
  const segments = normalizedInput.split('/');
  if (segments.some((seg) => seg === '..')) {
    throw new ColabAdapterError('INVALID_INPUT', '路径不能包含 .. 越界引用');
  }
  const root = path.resolve(projectRoot);
  const resolved = path.resolve(root, ...segments);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new ColabAdapterError('INVALID_INPUT', '路径超出项目工作目录范围');
  }
  return resolved;
}

export async function resolveSafeExistingProjectPath(
  projectRoot: string,
  relPath: string,
): Promise<string> {
  const rootReal = await fs.realpath(projectRoot);
  const candidate = resolveSafeProjectPath(rootReal, relPath);
  const realTarget = await fs.realpath(candidate);
  if (realTarget !== rootReal && !realTarget.startsWith(`${rootReal}${path.sep}`)) {
    throw new ColabAdapterError('INVALID_INPUT', '目标文件符号链接越出项目根目录');
  }
  return realTarget;
}

export async function readProjectState(
  projectId: string,
  dataDir?: string,
): Promise<DirectorProjectStateFile> {
  if (!PROJECT_ID_REGEX.test(projectId)) {
    return { schemaVersion: 1, shots: [], customCameras: [], updatedAt: '' };
  }
  const filePath = getProjectStateFilePath(projectId, dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = projectStateFileSchema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }
    return { schemaVersion: 1, shots: [], customCameras: [], updatedAt: '' };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { schemaVersion: 1, shots: [], customCameras: [], updatedAt: '' };
    }
    throw err;
  }
}

export async function writeProjectState(
  projectId: string,
  input: { shots: DirectorShotItem[]; customCameras: BlenderCameraNote[] },
  dataDir?: string,
): Promise<DirectorProjectStateFile> {
  if (!PROJECT_ID_REGEX.test(projectId)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的项目 ID');
  }
  const validated = projectStateFileSchema.parse({
    schemaVersion: 1,
    shots: input.shots,
    customCameras: input.customCameras,
    updatedAt: new Date().toISOString(),
  });
  await enqueueTask(async () => {
    await atomicWriteJson(getProjectStateFilePath(projectId, dataDir), validated);
  });
  return validated;
}
