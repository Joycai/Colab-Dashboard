import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import {
  buildMiniMaxH3ComfyWorkflow,
  type MiniMaxH3WeightSelection,
  resolveMiniMaxH3WeightSelection,
} from '@/lib/studio/models/minimax-h3';
import {
  buildMiniMaxH3ImageComfyWorkflow,
  type MiniMaxH3ImageWeightSelection,
  resolveMiniMaxH3ImageWeightSelection,
} from '@/lib/studio/models/minimax-h3-image';
import type {
  CreateStudioJobRequest,
  PublicStudioJob,
  StudioAssetRecord,
  StudioJobRecord,
} from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import {
  createJobRecord,
  getAssetsByIds,
  getAssetWithAbsolutePath,
  getRawJobById,
  saveOutputAsset,
  updateJobRecord,
} from './asset-store';
import {
  downloadComfyOutputFile,
  extractChoiceListFromObjectInfo,
  extractComfyOutputFiles,
  getComfyHistory,
  getComfyQueue,
  getObjectInfo,
  interruptComfyExecution,
  queueComfyPrompt,
  uploadImageToComfy,
} from './comfy-client';
import { runMockStudioJob } from './mock-engine';
import { ensureStudioTunnel } from './tunnel-manager';

interface ActiveJobHandle {
  controller: AbortController;
  baseUrl?: string;
}

interface JobsGlobalStore {
  activeHandles: Map<string, ActiveJobHandle>;
}

const globalForJobs = globalThis as typeof globalThis & {
  __colabDashboardStudioJobs?: JobsGlobalStore;
};

function getJobsStore(): JobsGlobalStore {
  if (!globalForJobs.__colabDashboardStudioJobs) {
    globalForJobs.__colabDashboardStudioJobs = {
      activeHandles: new Map(),
    };
  }
  return globalForJobs.__colabDashboardStudioJobs;
}

function collectInputAssetIds(request: CreateStudioJobRequest): string[] {
  const { params } = request;
  if (params.modelId === 'minimax-h3-image') {
    return params.mode === 'edit' ? Array.from(new Set(params.refAssetIds)) : [];
  }
  const ids: string[] = [];
  if (params.mode === 'ref2va') {
    ids.push(...params.refAssetIds);
  } else if (params.mode === 'fl2va') {
    if (params.firstFrameAssetId) ids.push(params.firstFrameAssetId);
    if (params.lastFrameAssetId) ids.push(params.lastFrameAssetId);
  }
  return Array.from(new Set(ids));
}

function pickBestMatchingFile(
  desired: string,
  candidates: string[],
  modeFilter?: 'ref2va' | 'fl2va',
): string {
  if (candidates.length === 0) return desired;
  if (candidates.includes(desired)) return desired;

  if (modeFilter) {
    const modeMatched = candidates.find(
      (c) => c.toLowerCase().includes(modeFilter) && c.includes('minimax_h3'),
    );
    if (modeMatched) return modeMatched;
  }

  return desired;
}

async function resolveRemoteWeights(
  baseUrl: string,
  request: CreateStudioJobRequest,
): Promise<{
  weights: MiniMaxH3WeightSelection;
  hasSagePatchNode: boolean;
}> {
  if (request.params.modelId !== 'minimax-h3') {
    throw new Error('resolveRemoteWeights only accepts minimax-h3 video jobs');
  }
  const desired = resolveMiniMaxH3WeightSelection(
    request.gpuModel,
    request.params.mode,
    request.params.turboMode,
  );

  try {
    const [unetInfo, clipInfo, vaeInfo, loraInfo, sageInfo] =
      await Promise.all([
        getObjectInfo(baseUrl, 'UNETLoader'),
        getObjectInfo(baseUrl, 'CLIPLoader'),
        getObjectInfo(baseUrl, 'VAELoader'),
        getObjectInfo(baseUrl, 'LoraLoaderModelOnly'),
        getObjectInfo(baseUrl, 'MiniMaxH3MemoryEfficientSageAttentionPatch').catch(
          () => ({}),
        ),
      ]);

    const unets = extractChoiceListFromObjectInfo(unetInfo, 'UNETLoader', 'unet_name');
    const clips = extractChoiceListFromObjectInfo(clipInfo, 'CLIPLoader', 'clip_name');
    const vaes = extractChoiceListFromObjectInfo(vaeInfo, 'VAELoader', 'vae_name');
    const loras = extractChoiceListFromObjectInfo(
      loraInfo,
      'LoraLoaderModelOnly',
      'lora_name',
    );

    const ditMode: 'ref2va' | 'fl2va' =
      request.params.mode === 'ref2va' ? 'ref2va' : 'fl2va';

    const matchedDit = pickBestMatchingFile(desired.dit, unets, ditMode);
    const matchedClip =
      clips.find((c) => c === desired.textEncoder) ??
      clips.find((c) => c.includes('qwen3vl')) ??
      desired.textEncoder;
    const matchedVideoVae =
      vaes.find((v) => v === desired.videoVae) ??
      vaes.find((v) => v.includes('video_vae')) ??
      desired.videoVae;
    const matchedAudioVae =
      vaes.find((v) => v === desired.audioVae) ??
      vaes.find((v) => v.includes('audio_vae')) ??
      desired.audioVae;

    const { mode } = request.params;
    let matchedLora = desired.lora;
    if (matchedLora) {
      const token =
        mode === 'ref2va'
          ? 'ref2v_turbo'
          : request.params.turboMode === 'turbo-4step'
            ? 'fl2v_turbo_4step'
            : 'fl2v_turbo_8step';
      matchedLora =
        loras.find((l) => l === desired.lora) ??
        loras.find((l) => l.includes(token)) ??
        desired.lora;
    }

    return {
      weights: {
        dit: matchedDit,
        textEncoder: matchedClip,
        videoVae: matchedVideoVae,
        audioVae: matchedAudioVae,
        lora: matchedLora,
      },
      hasSagePatchNode: Boolean(
        sageInfo && 'MiniMaxH3MemoryEfficientSageAttentionPatch' in sageInfo,
      ),
    };
  } catch {
    return {
      weights: desired,
      hasSagePatchNode: false,
    };
  }
}

function detectImageConditioningAutogrow(objectInfo: Record<string, unknown>): {
  prefix: string;
  startIndex: number;
} {
  const nodeMeta = objectInfo['MiniMaxH3ImageConditioning'] as
    | {
        input?: {
          optional?: {
            images?: unknown;
          };
        };
      }
    | undefined;
  const imagesSpec = nodeMeta?.input?.optional?.images;
  if (Array.isArray(imagesSpec) && imagesSpec[0] === 'AUTOGROW') {
    const opts = (imagesSpec[1] ?? {}) as {
      template?: { prefix?: string; start?: number };
    };
    const rawPrefix = opts.template?.prefix;
    if (typeof rawPrefix === 'string' && rawPrefix.length > 0) {
      const normalizedPrefix = rawPrefix.startsWith('images.')
        ? rawPrefix
        : `images.${rawPrefix}`;
      const startIdx =
        typeof opts.template?.start === 'number' ? opts.template.start : 1;
      return { prefix: normalizedPrefix, startIndex: startIdx };
    }
  }
  return { prefix: 'images.image_', startIndex: 1 };
}

async function resolveRemoteImageWeights(
  baseUrl: string,
  request: CreateStudioJobRequest,
): Promise<{
  weights: MiniMaxH3ImageWeightSelection;
  hasSagePatchNode: boolean;
  autogrow: { prefix: string; startIndex: number };
}> {
  const desired = resolveMiniMaxH3ImageWeightSelection(request.gpuModel);

  try {
    const [unetInfo, clipInfo, vaeInfo, condInfo, sageInfo] =
      await Promise.all([
        getObjectInfo(baseUrl, 'UNETLoader'),
        getObjectInfo(baseUrl, 'CLIPLoader'),
        getObjectInfo(baseUrl, 'VAELoader'),
        getObjectInfo(baseUrl, 'MiniMaxH3ImageConditioning').catch(() => ({})),
        getObjectInfo(
          baseUrl,
          'MiniMaxH3MemoryEfficientSageAttentionPatch',
        ).catch(() => ({})),
      ]);

    const unets = extractChoiceListFromObjectInfo(
      unetInfo,
      'UNETLoader',
      'unet_name',
    );
    const clips = extractChoiceListFromObjectInfo(
      clipInfo,
      'CLIPLoader',
      'clip_name',
    );
    const vaes = extractChoiceListFromObjectInfo(
      vaeInfo,
      'VAELoader',
      'vae_name',
    );

    const matchedDit =
      unets.find((u) => u === desired.dit) ??
      unets.find((u) => u.toLowerCase().includes('minimax_h3_image')) ??
      desired.dit;
    const matchedClip =
      clips.find((c) => c === desired.textEncoder) ??
      clips.find((c) => c.toLowerCase().includes('qwen3vl')) ??
      desired.textEncoder;
    const matchedVae =
      vaes.find((v) => v === desired.vae) ??
      vaes.find((v) => v.toLowerCase().includes('image_vae')) ??
      desired.vae;

    return {
      weights: {
        dit: matchedDit,
        textEncoder: matchedClip,
        vae: matchedVae,
      },
      hasSagePatchNode: Boolean(
        sageInfo && 'MiniMaxH3MemoryEfficientSageAttentionPatch' in sageInfo,
      ),
      autogrow: detectImageConditioningAutogrow(condInfo),
    };
  } catch {
    return {
      weights: desired,
      hasSagePatchNode: false,
      autogrow: { prefix: 'images.image_', startIndex: 1 },
    };
  }
}

async function waitForComfyPromptCompletion(
  baseUrl: string,
  promptId: string,
  jobId: string,
  startedAt: number,
  signal: AbortSignal,
  dataDir?: string,
) {
  const deadline = Date.now() + 45 * 60 * 1000;
  while (Date.now() < deadline) {
    if (signal.aborted) {
      await interruptComfyExecution(baseUrl);
      throw new Error('ABORTED');
    }

    const history = await getComfyHistory(baseUrl, promptId);
    if (history) {
      const statusStr = history.status?.status_str;
      if (statusStr === 'error') {
        const msg = JSON.stringify(history.status ?? {});
        throw new Error(`ComfyUI 执行失败: ${redactSensitiveText(msg).slice(0, 1200)}`);
      }
      return history;
    }

    const queue = await getComfyQueue(baseUrl);
    const elapsedSec = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    const runningHere = queue.runningPromptIds.includes(promptId);
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        elapsedSec,
        progressText: runningHere
          ? `ComfyUI 采样生成中（已耗时 ${elapsedSec.toFixed(0)}s）…`
          : `ComfyUI 队列排队中（待处理 ${queue.pendingCount}，已等待 ${elapsedSec.toFixed(0)}s）…`,
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, 2_500);
      timer.unref();
      const onAbort = () => {
        clearTimeout(timer);
        reject(new Error('ABORTED'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  throw new Error('等待 ComfyUI 生成结果超时');
}

function isSageCompatibilityError(message: string): boolean {
  return /sageattention|sage_attn|cuda architecture|MiniMaxH3MemoryEfficientSageAttentionPatch/i.test(
    message,
  );
}

async function executeRealStudioJob(
  jobId: string,
  request: CreateStudioJobRequest,
  handle: ActiveJobHandle,
  dataDir?: string,
): Promise<void> {
  const startedAt = Date.now();
  const { signal } = handle.controller;

  try {
    const tunnel = await ensureStudioTunnel(request.sessionName);
    if (!tunnel.comfyReady || !tunnel.localUrl) {
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '当前实例 ComfyUI 服务尚未就绪，请先点击顶部「一键准备环境」或确认远程 ComfyUI 已在 8188 端口运行。',
      );
    }
    const baseUrl = tunnel.localUrl;
    handle.baseUrl = baseUrl;

    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'uploading',
        progressText: '正在上传参考图至远端 ComfyUI…',
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );

    const uploadedByAssetId = new Map<string, string>();
    for (const assetId of collectInputAssetIds(request)) {
      if (signal.aborted) throw new Error('ABORTED');
      const found = await getAssetWithAbsolutePath(assetId, dataDir);
      if (!found) {
        throw new ColabAdapterError(
          'INVALID_INPUT',
          `找不到本地输入素材：${assetId}`,
        );
      }
      const fileBuf = await fs.readFile(found.absolutePath);
      const uploadedName = await uploadImageToComfy(baseUrl, {
        buffer: fileBuf,
        filename: `${assetId.slice(0, 8)}-${found.asset.filename}`,
        mimeType: found.asset.mimeType,
      });
      uploadedByAssetId.set(assetId, uploadedName);
    }

    let runWithSage = false;
    let submitAndWait: (useSage: boolean) => Promise<Awaited<ReturnType<typeof waitForComfyPromptCompletion>>>;

    if (request.params.modelId === 'minimax-h3-image') {
      const imageParams = request.params;
      const { weights, hasSagePatchNode, autogrow } =
        await resolveRemoteImageWeights(baseUrl, request);
      runWithSage =
        imageParams.attentionMode === 'scoped-sage' && hasSagePatchNode;
      const filenamePrefix = `image/studio_${jobId.slice(0, 8)}`;

      submitAndWait = async (useSage: boolean) => {
        const workflow = buildMiniMaxH3ImageComfyWorkflow({
          params: imageParams,
          weights,
          uploadedRefFilenames: imageParams.refAssetIds.map(
            (id) => uploadedByAssetId.get(id) ?? '',
          ),
          filenamePrefix,
          useScopedSagePatch: useSage,
          imageInputPrefix: autogrow.prefix,
          imageInputStartIndex: autogrow.startIndex,
        });

        const { promptId } = await queueComfyPrompt(baseUrl, workflow);
        await updateJobRecord(
          jobId,
          (cur) => ({
            ...cur,
            status: 'running',
            promptId,
            usedSageAttention: useSage,
            progressText: `已入队 ComfyUI (${promptId.slice(0, 8)})，开始生图推理…`,
            updatedAt: new Date().toISOString(),
          }),
          dataDir,
        );

        return waitForComfyPromptCompletion(
          baseUrl,
          promptId,
          jobId,
          startedAt,
          signal,
          dataDir,
        );
      };
    } else {
      const videoParams = request.params;
      const { weights, hasSagePatchNode } = await resolveRemoteWeights(
        baseUrl,
        request,
      );

      runWithSage =
        videoParams.attentionMode === 'scoped-sage' && hasSagePatchNode;
      const filenamePrefix = `video/studio_${jobId.slice(0, 8)}`;

      submitAndWait = async (useSage: boolean) => {
        const workflow = buildMiniMaxH3ComfyWorkflow({
          params: videoParams,
          weights,
          uploadedRefFilenames: videoParams.refAssetIds.map(
            (id) => uploadedByAssetId.get(id) ?? '',
          ),
          uploadedFirstFrameFilename: videoParams.firstFrameAssetId
            ? uploadedByAssetId.get(videoParams.firstFrameAssetId)
            : undefined,
          uploadedLastFrameFilename: videoParams.lastFrameAssetId
            ? uploadedByAssetId.get(videoParams.lastFrameAssetId)
            : undefined,
          filenamePrefix,
          useScopedSagePatch: useSage,
        });

        const { promptId } = await queueComfyPrompt(baseUrl, workflow);
        await updateJobRecord(
          jobId,
          (cur) => ({
            ...cur,
            status: 'running',
            promptId,
            usedSageAttention: useSage,
            progressText: `已入队 ComfyUI (${promptId.slice(0, 8)})，开始推理…`,
            updatedAt: new Date().toISOString(),
          }),
          dataDir,
        );

        return waitForComfyPromptCompletion(
          baseUrl,
          promptId,
          jobId,
          startedAt,
          signal,
          dataDir,
        );
      };
    }

    let history;
    try {
      history = await submitAndWait(runWithSage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (runWithSage && isSageCompatibilityError(msg)) {
        await updateJobRecord(
          jobId,
          (cur) => ({
            ...cur,
            fallbackNotice:
              '检测到远端 SageAttention 版本或 CUDA 架构不兼容，已自动切换为 PyTorch SDPA 重试。',
            progressText: 'SageAttention 不兼容，正自动切换 PyTorch SDPA 重试…',
            updatedAt: new Date().toISOString(),
          }),
          dataDir,
        );
        history = await submitAndWait(false);
      } else {
        throw err;
      }
    }

    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'downloading',
        progressText: '推理完成，正在下载生成结果到本地画廊…',
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );

    const outputRefs = extractComfyOutputFiles(history);
    if (outputRefs.length === 0) {
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        'ComfyUI 任务已完成，但未在 outputs 中找到可下载的视频或图片产物',
      );
    }

    const savedOutputs: StudioAssetRecord[] = [];
    for (const ref of outputRefs) {
      const buf = await downloadComfyOutputFile(baseUrl, ref);
      const lower = ref.filename.toLowerCase();
      const mimeType =
        ref.kind === 'video'
          ? lower.endsWith('.webm')
            ? 'video/webm'
            : 'video/mp4'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/png';
      const resolvedWidth =
        request.params.width > 0 ? request.params.width : undefined;
      const resolvedHeight =
        request.params.height > 0 ? request.params.height : undefined;
      const saved = await saveOutputAsset(
        {
          jobId,
          buffer: buf,
          filename: ref.filename,
          mimeType,
          kind: ref.kind,
          ...(resolvedWidth ? { width: resolvedWidth } : {}),
          ...(resolvedHeight ? { height: resolvedHeight } : {}),
          ...(ref.kind === 'video' && request.params.modelId === 'minimax-h3'
            ? {
                durationSec: Number((request.params.length / 24).toFixed(2)),
                fps: 24,
                hasAudio: true,
              }
            : {}),
        },
        dataDir,
      );
      savedOutputs.push(saved);
    }

    const now = new Date().toISOString();
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'succeeded',
        progressText: '生成完成，已保存至本地作品库',
        outputAssetIds: savedOutputs.map((item) => item.id),
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: now,
        completedAt: now,
      }),
      dataDir,
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'cancelled',
          progressText: '任务已取消',
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: new Date().toISOString(),
        }),
        dataDir,
      );
      return;
    }

    const message =
      err instanceof Error ? redactSensitiveText(err.message) : '生成任务失败';
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'failed',
        progressText: '生成失败',
        errorMessage: message,
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );
  } finally {
    getJobsStore().activeHandles.delete(jobId);
  }
}

export async function submitStudioJob(
  request: CreateStudioJobRequest,
  dataDir?: string,
): Promise<PublicStudioJob> {
  const inputAssetIds = collectInputAssetIds(request);
  const resolvedInputs = await getAssetsByIds(inputAssetIds, dataDir);
  if (resolvedInputs.length !== inputAssetIds.length) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '部分参考图片素材不存在或已被清理，请重新上传后再提交',
    );
  }

  const now = new Date().toISOString();
  const jobId = randomUUID();
  const initialRecord: StudioJobRecord = {
    id: jobId,
    modality: request.modality,
    modelId: request.params.modelId,
    sessionName: request.sessionName,
    gpuModel: request.gpuModel ?? null,
    status: 'queued',
    progressText: '已提交，等待执行…',
    usedSageAttention: false,
    params: request.params,
    inputAssetIds,
    outputAssetIds: [],
    createdAt: now,
    updatedAt: now,
  };

  const created = await createJobRecord(initialRecord, dataDir);
  const handle: ActiveJobHandle = {
    controller: new AbortController(),
  };
  getJobsStore().activeHandles.set(jobId, handle);

  const envCfg = getServerEnv();
  if (envCfg.cliMode === 'mock') {
    void runMockStudioJob(jobId, request, handle.controller.signal, dataDir).finally(
      () => {
        getJobsStore().activeHandles.delete(jobId);
      },
    );
  } else {
    void executeRealStudioJob(jobId, request, handle, dataDir);
  }

  return created;
}

export async function cancelStudioJob(
  jobId: string,
  dataDir?: string,
): Promise<boolean> {
  const raw = await getRawJobById(jobId, dataDir);
  if (!raw) {
    return false;
  }

  const handle = getJobsStore().activeHandles.get(jobId);
  if (handle) {
    handle.controller.abort();
    if (handle.baseUrl) {
      await interruptComfyExecution(handle.baseUrl);
    }
  } else if (
    raw.status === 'queued' ||
    raw.status === 'uploading' ||
    raw.status === 'running' ||
    raw.status === 'downloading'
  ) {
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'cancelled',
        progressText: '任务已取消',
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );
  }

  return true;
}
