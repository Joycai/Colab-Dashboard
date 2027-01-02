import 'server-only';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  BlenderCameraNote,
  BlenderStatus,
  ConvertBlendResult,
} from '@/lib/schemas/director';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { writeFileAtomic } from '@/server/fs/atomic-json-store';
import {
  getGlbCacheDir,
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
} from './project-store';

const execFileAsync = promisify(execFile);

const CACHE_KEY_REGEX = /^[a-f0-9]{24}$/;

const EXPORT_GLB_PY = `import json
import sys
import bpy
from mathutils import Vector

argv = sys.argv
if "--" not in argv:
    raise RuntimeError("Missing -- arguments for output glb and meta json")
args = argv[argv.index("--") + 1 :]
out_glb = args[0]
out_meta = args[1]

def b2t(vec):
    return [round(float(vec[0]), 4), round(float(vec[2]), 4), round(float(-vec[1]), 4)]

cameras = []
for obj in bpy.data.objects:
    if obj.type != "CAMERA":
        continue
    mat = obj.matrix_world
    pos = mat.to_translation()
    forward = mat.to_quaternion() @ Vector((0.0, 0.0, -5.0))
    target = pos + forward
    lens = float(getattr(obj.data, "lens", 35.0) or 35.0)
    cameras.append({
        "name": obj.name,
        "focalLengthMm": max(8.0, min(300.0, lens)),
        "position": b2t(pos),
        "target": b2t(target),
        "note": "Extracted from .blend",
        "source": "blend",
    })

with open(out_meta, "w", encoding="utf-8") as f:
    json.dump({"cameras": cameras}, f, ensure_ascii=False, indent=2)

try:
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_cameras=True,
        export_apply=True,
        export_materials="EXPORT",
    )
except TypeError:
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
    )
`;

function candidateBlenderPaths(): string[] {
  const list: string[] = [];
  const envPath = process.env.BLENDER_PATH?.trim();
  if (envPath) list.push(envPath);
  if (process.platform === 'darwin') {
    list.push(
      '/opt/homebrew/bin/blender',
      '/usr/local/bin/blender',
      '/Applications/Blender.app/Contents/MacOS/Blender',
    );
  } else if (process.platform === 'linux') {
    list.push('/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender');
  } else if (process.platform === 'win32') {
    list.push(
      'C:\\Program Files\\Blender Foundation\\Blender 4.3\\blender.exe',
      'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
    );
  }
  list.push('blender');
  return list;
}

const EXPORT_SCRIPT_HASH = createHash('sha256')
  .update(EXPORT_GLB_PY)
  .digest('hex')
  .slice(0, 8);

export async function detectBlenderBinary(): Promise<BlenderStatus> {
  for (const candidate of candidateBlenderPaths()) {
    try {
      const { stdout } = await execFileAsync(candidate, ['--version'], {
        shell: false,
        timeout: 5_000,
      });
      const match = /Blender\s+([\d.]+)/i.exec(stdout);
      return {
        available: true,
        path: candidate,
        version: match ? match[1] : null,
      };
    } catch {
      // try next candidate
    }
  }
  return { available: false, path: null, version: null };
}

export function getCachedGlbPath(cacheKey: string, dataDir?: string): string {
  if (!CACHE_KEY_REGEX.test(cacheKey)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的 3D 缓存键值');
  }
  return path.join(getGlbCacheDir(dataDir), `${cacheKey}.glb`);
}

async function readCamerasMeta(metaPath: string): Promise<BlenderCameraNote[]> {
  try {
    const raw = await fs.readFile(metaPath, 'utf8');
    const parsed = JSON.parse(raw) as { cameras?: BlenderCameraNote[] };
    return Array.isArray(parsed.cameras) ? parsed.cameras : [];
  } catch {
    return [];
  }
}

export async function convertBlendToGlb(
  projectId: string,
  relPath: string,
  dataDir?: string,
): Promise<ConvertBlendResult> {
  if (!relPath.toLowerCase().endsWith('.blend')) {
    throw new ColabAdapterError('INVALID_INPUT', '仅支持转换 .blend 场景文件');
  }

  const projectRoot = await resolveProjectRoot(projectId, dataDir);
  let absBlendPath: string;
  try {
    absBlendPath = await resolveSafeExistingProjectPath(projectRoot, relPath);
  } catch (err) {
    if (err instanceof ColabAdapterError) throw err;
    throw new ColabAdapterError('SESSION_NOT_FOUND', `找不到模型文件：${relPath}`);
  }

  const stat = await fs.stat(absBlendPath);
  const cacheKey = createHash('sha256')
    .update(`${absBlendPath}:${stat.mtimeMs}:${stat.size}`)
    .digest('hex')
    .slice(0, 24);

  const cacheDir = getGlbCacheDir(dataDir);
  await fs.mkdir(cacheDir, { recursive: true });

  const finalGlbPath = path.join(cacheDir, `${cacheKey}.glb`);
  const finalMetaPath = path.join(cacheDir, `${cacheKey}.cameras.json`);

  try {
    await fs.access(finalGlbPath);
    const cameras = await readCamerasMeta(finalMetaPath);
    return {
      cacheKey,
      glbUrl: `/api/director/previs/cache/${cacheKey}`,
      cameras,
      cached: true,
    };
  } catch {
    // not cached yet
  }

  const blender = await detectBlenderBinary();
  if (!blender.available || !blender.path) {
    throw new ColabAdapterError(
      'CLI_NOT_FOUND',
      '本机未检测到 Blender CLI（可安装 Blender 或设置 BLENDER_PATH 环境变量），也可以直接加载 .glb / .gltf / .obj 模型。',
    );
  }

  const scriptPath = path.join(cacheDir, `export_glb_${EXPORT_SCRIPT_HASH}.py`);
  try {
    await fs.access(scriptPath);
  } catch {
    await writeFileAtomic(scriptPath, EXPORT_GLB_PY, { mode: 0o600 });
  }

  const runId = randomUUID().slice(0, 8);
  const tmpGlbPath = path.join(cacheDir, `.${cacheKey}.${runId}.glb`);
  const tmpMetaPath = path.join(cacheDir, `.${cacheKey}.${runId}.cameras.json`);

  try {
    await execFileAsync(
      blender.path,
      [
        '--background',
        '--disable-autoexec',
        absBlendPath,
        '--python',
        scriptPath,
        '--',
        tmpGlbPath,
        tmpMetaPath,
      ],
      {
        shell: false,
        timeout: 120_000,
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    await fs.access(tmpGlbPath);
    await fs.rename(tmpGlbPath, finalGlbPath);
    try {
      await fs.rename(tmpMetaPath, finalMetaPath);
    } catch {
      // camera meta is optional
    }

    const cameras = await readCamerasMeta(finalMetaPath);
    return {
      cacheKey,
      glbUrl: `/api/director/previs/cache/${cacheKey}`,
      cameras,
      cached: false,
    };
  } catch (err) {
    await fs.rm(tmpGlbPath, { force: true }).catch(() => undefined);
    await fs.rm(tmpMetaPath, { force: true }).catch(() => undefined);
    const stderr =
      err && typeof err === 'object' && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr ?? '')
        : err instanceof Error
          ? err.message
          : 'Blender 导出失败';
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `Blender 转换 GLB 失败：${redactSensitiveText(stderr).slice(-800)}`,
    );
  }
}
