import 'server-only';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import {
  SECRET_KEEP_SENTINEL,
  type DirectorContinuationOption,
  directorContinuationOptionSchema,
  type DirectorContinuationRequest,
  type DirectorContinuationResponse,
  type DirectorLlmConfig,
  directorLlmConfigSchema,
  type DownloadCandidate,
  type ProjectMediaFile,
  type PublicDirectorLlmConfig,
  type RevealFilesRequest,
  type UpdateDirectorLlmConfigRequest,
} from '@/lib/schemas/director';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { writeFileAtomic } from '@/server/fs/atomic-json-store';
import { fetchWithSafeRedirects } from '@/server/http/url-guard';
import { runLlmChatCompletion } from '@/server/llm/runtime-orchestrator';
import {
  getAssetWithAbsolutePath,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
} from '@/server/studio/asset-store';
import { buildProjectFileUrl, scanDirectorProject } from './project-scanner';
import {
  getDirectorDataDir,
  getRegisteredProject,
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
  resolveSafeWritableProjectPath,
} from './project-store';

const execFileAsync = promisify(execFile);

const DOWNLOAD_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const DOWNLOAD_VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
const ALLOWED_MEDIA_EXTS = new Set([
  ...DOWNLOAD_IMAGE_EXTS,
  ...DOWNLOAD_VIDEO_EXTS,
]);

const DEFAULT_LLM_CONFIG: DirectorLlmConfig = {
  mode: 'colab-llm',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  model: 'gemini-2.5-flash',
  apiKey: '',
  supportsVision: true,
};

function getLlmConfigPath(dataDir?: string): string {
  return path.join(getDirectorDataDir(dataDir), 'llm-config.json');
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

function maskKey(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '••••••';
  return `${value.slice(0, 3)}••••${value.slice(-2)}`;
}

export function toPublicDirectorLlmConfig(
  cfg: DirectorLlmConfig,
): PublicDirectorLlmConfig {
  const { apiKey, ...rest } = cfg;
  return {
    ...rest,
    hasApiKey: apiKey.length > 0,
    maskedApiKey: maskKey(apiKey),
  };
}

export async function readDirectorLlmConfig(
  dataDir?: string,
): Promise<DirectorLlmConfig> {
  const filePath = getLlmConfigPath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = directorLlmConfigSchema.safeParse(parsed);
    return validated.success ? validated.data : { ...DEFAULT_LLM_CONFIG };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ...DEFAULT_LLM_CONFIG };
    }
    throw err;
  }
}

export async function readPublicDirectorLlmConfig(
  dataDir?: string,
): Promise<PublicDirectorLlmConfig> {
  const cfg = await readDirectorLlmConfig(dataDir);
  return toPublicDirectorLlmConfig(cfg);
}

export async function saveDirectorLlmConfig(
  patch: UpdateDirectorLlmConfigRequest,
  dataDir?: string,
): Promise<PublicDirectorLlmConfig> {
  return enqueueWrite(async () => {
    const current = await readDirectorLlmConfig(dataDir);
    let nextApiKey = current.apiKey;
    if (patch.apiKey !== undefined) {
      if (patch.apiKey === SECRET_KEEP_SENTINEL) {
        nextApiKey = current.apiKey;
      } else {
        nextApiKey = patch.apiKey;
      }
    }

    const merged = directorLlmConfigSchema.parse({
      mode: patch.mode ?? current.mode,
      baseUrl: patch.baseUrl !== undefined ? patch.baseUrl : current.baseUrl,
      model: patch.model !== undefined ? patch.model : current.model,
      apiKey: nextApiKey,
      supportsVision: patch.supportsVision ?? current.supportsVision,
    });

    const filePath = getLlmConfigPath(dataDir);
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = path.join(dir, `.llm-config.${process.pid}.${randomUUID()}.tmp`);
    try {
      await fs.writeFile(tmpPath, `${JSON.stringify(merged, null, 2)}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      });
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }

    return toPublicDirectorLlmConfig(merged);
  });
}

function getDefaultDownloadsDir(): string {
  return path.join(os.homedir(), 'Downloads');
}

export async function listRecentDownloadMedia(
  limit = 15,
  downloadsDir?: string,
): Promise<DownloadCandidate[]> {
  const dir = downloadsDir ?? getDefaultDownloadsDir();
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const candidates: Array<DownloadCandidate & { mtimeMs: number }> = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!ALLOWED_MEDIA_EXTS.has(ext)) continue;
    const full = path.join(dir, entry.name);
    try {
      const stat = await fs.stat(full);
      if (stat.size === 0) continue;
      candidates.push({
        filename: entry.name,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        ext,
        kind: DOWNLOAD_VIDEO_EXTS.has(ext) ? 'video' : 'image',
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // skip unreadable file
    }
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates.slice(0, Math.max(1, limit)).map((item) => ({
    filename: item.filename,
    sizeBytes: item.sizeBytes,
    updatedAt: item.updatedAt,
    ext: item.ext,
    kind: item.kind,
  }));
}

function sanitizePrefix(raw?: string): string {
  const cleaned = (raw ?? 'flow')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'flow';
}

export async function importDownloadToProjectDaily(
  projectId: string,
  filename: string,
  shotId?: string,
  dataDir?: string,
  downloadsDir?: string,
): Promise<ProjectMediaFile> {
  const trimmed = filename.trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    path.basename(trimmed) !== trimmed
  ) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的文件名（仅允许下载目录内的单文件名）');
  }
  const ext = path.extname(trimmed).toLowerCase();
  if (!ALLOWED_MEDIA_EXTS.has(ext)) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `不支持的媒体格式：${ext}`,
    );
  }

  const baseDir = downloadsDir ?? getDefaultDownloadsDir();
  const realBase = await fs.realpath(baseDir).catch(() => {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '无法访问下载目录');
  });
  const candidate = path.resolve(realBase, trimmed);
  const realSrc = await fs.realpath(candidate).catch(() => {
    throw new ColabAdapterError('SESSION_NOT_FOUND', `找不到下载文件：${trimmed}`);
  });
  if (!realSrc.startsWith(`${realBase}${path.sep}`)) {
    throw new ColabAdapterError('INVALID_INPUT', '下载文件符号链接越出下载目录');
  }

  const projectRoot = await resolveProjectRoot(projectId, dataDir);
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const prefix = sanitizePrefix(shotId || 'flow');
  const destName = `${prefix}_flow_${stamp}_${randomUUID().slice(0, 6)}${ext}`;
  const relPath = `05_outputs/dailies/${destName}`;
  const absDest = await resolveSafeWritableProjectPath(projectRoot, relPath);

  await fs.mkdir(path.dirname(absDest), { recursive: true });
  await fs.copyFile(realSrc, absDest);
  const stat = await fs.stat(absDest);

  return {
    relPath,
    name: destName,
    group: 'dailies',
    kind: DOWNLOAD_VIDEO_EXTS.has(ext) ? 'video' : 'image',
    ext,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    url: buildProjectFileUrl(projectId, relPath),
  };
}

function detectUploadMediaFormat(
  buffer: Buffer,
): { ext: string; kind: 'video' | 'image' } | null {
  if (buffer.length >= 8) {
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { ext: '.png', kind: 'image' };
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { ext: '.jpg', kind: 'image' };
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: '.webp', kind: 'image' };
    }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    return { ext: brand.startsWith('qt') ? '.mov' : '.mp4', kind: 'video' };
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { ext: '.webm', kind: 'video' };
  }
  return null;
}

export async function importBufferToProjectDaily(
  projectId: string,
  buffer: Buffer,
  _originalFilename: string,
  shotId?: string,
  dataDir?: string,
): Promise<ProjectMediaFile> {
  if (buffer.length === 0) {
    throw new ColabAdapterError('INVALID_INPUT', '上传文件不能为空');
  }
  if (buffer.length > MAX_VIDEO_UPLOAD_BYTES) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `上传文件大小不能超过 ${Math.round(MAX_VIDEO_UPLOAD_BYTES / (1024 * 1024))} MB`,
    );
  }
  const detected = detectUploadMediaFormat(buffer);
  if (!detected) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '仅支持有效的 PNG/JPEG/WebP 图片或 MP4/MOV/WebM 视频文件',
    );
  }
  if (detected.kind === 'image' && buffer.length > MAX_IMAGE_UPLOAD_BYTES) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `上传图片大小不能超过 ${Math.round(MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024))} MB`,
    );
  }
  const projectRoot = await resolveProjectRoot(projectId, dataDir);
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const prefix = sanitizePrefix(shotId || 'flow');
  const destName = `${prefix}_flow_${stamp}_${randomUUID().slice(0, 6)}${detected.ext}`;
  const relPath = `05_outputs/dailies/${destName}`;
  const absDest = await resolveSafeWritableProjectPath(projectRoot, relPath);

  await writeFileAtomic(absDest, buffer, { mode: 0o644 });
  const stat = await fs.stat(absDest);

  return {
    relPath,
    name: destName,
    group: 'dailies',
    kind: detected.kind,
    ext: detected.ext,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    url: buildProjectFileUrl(projectId, relPath),
  };
}

export async function revealAssetsInFinder(
  request: RevealFilesRequest,
  dataDir?: string,
): Promise<{ revealedCount: number; paths: string[] }> {
  const projectRoot = await resolveProjectRoot(request.projectId, dataDir);
  const absPaths: string[] = [];

  for (const rel of request.relPaths) {
    try {
      const abs = await resolveSafeExistingProjectPath(projectRoot, rel);
      absPaths.push(abs);
    } catch {
      // skip missing or invalid
    }
  }

  for (const assetId of request.assetIds) {
    const found = await getAssetWithAbsolutePath(assetId, dataDir);
    if (found) {
      absPaths.push(found.absolutePath);
    }
  }

  const uniquePaths = Array.from(new Set(absPaths));
  if (uniquePaths.length === 0) {
    throw new ColabAdapterError('INVALID_INPUT', '没有可在 Finder 中定位的有效素材文件');
  }

  if (process.platform === 'darwin') {
    await execFileAsync('/usr/bin/open', ['-R', ...uniquePaths], {
      shell: false,
      timeout: 10_000,
    });
  } else {
    throw new ColabAdapterError('INVALID_INPUT', '当前系统暂不支持原生 Finder 定位，请手动查看目录');
  }

  return { revealedCount: uniquePaths.length, paths: uniquePaths };
}

const continuationJsonSchema = z.object({
  options: z.array(directorContinuationOptionSchema).min(1).max(6),
});

export function parseContinuationOptionsFromText(
  rawText: string,
): DirectorContinuationOption[] {
  const stripped = rawText
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();

  const tryParse = (candidate: string): DirectorContinuationOption[] | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      const wrapped = continuationJsonSchema.safeParse(parsed);
      if (wrapped.success) return wrapped.data.options;
      if (Array.isArray(parsed)) {
        const arr = z.array(directorContinuationOptionSchema).min(1).safeParse(parsed);
        if (arr.success) return arr.data;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const direct = tryParse(stripped);
  if (direct) return direct;

  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParse(stripped.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  return [
    {
      id: 'opt_1',
      title: '续拍建议（原始文本）',
      transitionType: 'extend',
      storyBeat: stripped.slice(0, 1800) || '模型未返回结构化方案',
      cameraAndMotion: '',
      flowVideoPrompt: stripped.slice(0, 2000) || 'Continue the scene smoothly.',
      flowVideoPromptZh: '',
      referenceImagePrompt: '',
      recommendedFlowMode: 'frames_to_video',
      recommendedRefsNote: '模型输出非标准 JSON，已保留原文供参考',
    },
  ];
}

function truncateText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}\n…(已截断)`;
}

export async function generateStoryContinuation(
  request: DirectorContinuationRequest,
  dataDir?: string,
): Promise<DirectorContinuationResponse> {
  const summary = await getRegisteredProject(request.projectId, dataDir);
  if (!summary) {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '未找到已打开的视频项目');
  }
  const realRoot = await resolveProjectRoot(request.projectId, dataDir);
  const detail = await scanDirectorProject(
    { ...summary, rootPath: realRoot, exists: true },
    dataDir,
  );

  // Assemble grounded project context
  const charSections = detail.references.characters
    .filter((c) =>
      request.characterIds.length === 0 || request.characterIds.includes(c.id),
    )
    .slice(0, 4)
    .map((c) => {
      const anchors = c.promptAnchors
        .map((a) => `  - ${a.label}: ${a.text}`)
        .join('\n');
      return `### 角色 ${c.displayName} (${c.id})\n${anchors || truncateText(c.specContent, 900)}`;
    })
    .join('\n\n');

  const sceneObj = request.sceneId
    ? detail.references.scenes.find((s) => s.id === request.sceneId)
    : detail.references.scenes[0];
  const sceneSection = sceneObj
    ? `### 场景 ${sceneObj.displayName} (${sceneObj.id})\n${truncateText(sceneObj.specContent, 900)}`
    : '';

  const recentShots = detail.shots
    .slice(-5)
    .map((s) => `- ${s.id} (${s.durationSec}s): ${s.summary || s.prompt.slice(0, 80)}`)
    .join('\n');

  const systemPrompt = [
    '你是一名资深的 AI 影视导演与分镜编剧，精通 Google Flow (Veo 3.1)、MiniMax-H3 与参考图生图提示词工程。',
    `请根据用户提供的「项目设定 + 上一段 Google Flow 片段内容 + 期望方向」，推演 ${request.optionCount} 个有戏剧张力、镜头衔接自然的下一步剧情与续拍方案。`,
    '严格只返回一个 JSON 对象（不要额外解释文字），格式如下：',
    '{',
    '  "options": [',
    '    {',
    '      "id": "opt_1",',
    '      "title": "方案短标题（中文）",',
    '      "transitionType": "extend | cut | reverse-shot | new-scene",',
    '      "storyBeat": "下一步剧情发展简述（中文，2-3句）",',
    '      "cameraAndMotion": "景别、机位角度与运镜设计（中文）",',
    '      "flowVideoPrompt": "可直接粘贴到 Google Flow / Veo 3.1 / H3 的高质量英文视频提示词（必须融入角色锁定词、风格锚点、清晰动作与运镜）",',
    '      "flowVideoPromptZh": "上述视频提示词的中文对照说明",',
    '      "referenceImagePrompt": "用于 MCP 生图生成下一段关键帧/首帧参考图的英文提示词（单一静态电影帧描述）",',
    '      "recommendedFlowMode": "extend | frames_to_video | ingredients_to_video",',
    '      "recommendedRefsNote": "建议同时喂给 Flow/MCP 的参考图说明（例如：上一段尾帧 + 女主校服四视图）"',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userPrompt = [
    detail.projectBrief
      ? `## 项目简介\n${truncateText(detail.projectBrief, 1000)}`
      : '',
    detail.storyScript
      ? `## 故事大纲\n${truncateText(detail.storyScript, 1500)}`
      : '',
    detail.styleBible.visualStyleAnchors
      ? `## 全局视觉风格锚点\n${detail.styleBible.visualStyleAnchors}`
      : '',
    charSections ? `## 相关角色设定与锁定词\n${charSections}` : '',
    sceneSection ? `## 当前场景设定\n${sceneSection}` : '',
    recentShots ? `## 近期分镜\n${recentShots}` : '',
    `## 上一段 Google Flow 片段内容\n${request.clipSummary}`,
    request.directionHint
      ? `## 导演期望下一步方向\n${request.directionHint}`
      : '',
    request.extractedFrameAssetIds.length > 0
      ? `（提示：已从上一段片段抽取 ${request.extractedFrameAssetIds.length} 张关键帧/尾帧作为衔接基准）`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const startedAt = Date.now();

  if (request.llmMode === 'colab-llm') {
    if (!request.colabSessionName) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        '使用 Colab /llm 网关时请先选择一个运行中的 LLM 实例',
      );
    }
    const res = await runLlmChatCompletion({
      sessionName: request.colabSessionName,
      systemPrompt,
      prompt: userPrompt,
      temperature: 0.7,
      maxTokens: 2048,
    });
    return {
      model: res.model,
      usedVisionFrames: false,
      latencyMs: Date.now() - startedAt,
      options: parseContinuationOptionsFromText(res.content),
      rawContent: res.content,
    };
  }

  // External OpenAI-compatible / Gemini OpenAI endpoint
  const cfg = await readDirectorLlmConfig(dataDir);
  if (!cfg.baseUrl) {
    throw new ColabAdapterError('INVALID_INPUT', '请先配置外部 LLM API Base URL');
  }
  const normalizedBase = cfg.baseUrl.replace(/\/+$/, '');
  const endpoint = normalizedBase.endsWith('/chat/completions')
    ? normalizedBase
    : `${normalizedBase}/chat/completions`;

  let userContent: string | Array<Record<string, unknown>> = userPrompt;
  let usedVisionFrames = false;

  if (
    request.sendFramesToVision &&
    cfg.supportsVision &&
    request.extractedFrameAssetIds.length > 0
  ) {
    const parts: Array<Record<string, unknown>> = [
      { type: 'text', text: userPrompt },
    ];
    for (const assetId of request.extractedFrameAssetIds.slice(0, 3)) {
      const found = await getAssetWithAbsolutePath(assetId, dataDir);
      if (!found) continue;
      const buf = await fs.readFile(found.absolutePath);
      parts.push({
        type: 'image_url',
        image_url: {
          url: `data:${found.asset.mimeType};base64,${buf.toString('base64')}`,
        },
      });
      usedVisionFrames = true;
    }
    if (usedVisionFrames) {
      userContent = parts;
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const response = await fetchWithSafeRedirects(
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model || 'gemini-2.5-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature: 0.7,
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(120_000),
    },
    { allowLoopback: true },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `外部 LLM API 请求失败 (HTTP ${response.status})：${redactSensitiveText(errText).slice(0, 500)}`,
    );
  }

  const json = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content ?? '';

  return {
    model: json.model || cfg.model,
    usedVisionFrames,
    latencyMs: Date.now() - startedAt,
    options: parseContinuationOptionsFromText(content),
    rawContent: content,
  };
}
