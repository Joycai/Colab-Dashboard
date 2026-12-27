import { z } from 'zod';
import {
  gpuModelSchema,
  sessionNameSchema,
} from '@/lib/schemas/common';
import {
  DRIVE_CACHE_MODES,
  MINIMAX_H3_ATTENTION_MODES,
  MINIMAX_H3_IMAGE_PROMPT_ENHANCERS,
  MINIMAX_H3_IMAGE_QUANT_PRESETS,
  MINIMAX_H3_TURBO_MODES,
  MINIMAX_H3_WORKFLOWS,
  QWEN_EDIT_2511_QUANT_PRESETS,
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

export const STUDIO_MODALITIES = ['video', 'image', 'character'] as const;
export const studioModalitySchema = z.enum(STUDIO_MODALITIES);
export type StudioModality = z.infer<typeof studioModalitySchema>;

export const STUDIO_MODEL_IDS = [
  'minimax-h3',
  'minimax-h3-image',
  'qwen-image-edit-2511',
] as const;
export const studioModelIdSchema = z.enum(STUDIO_MODEL_IDS);
export type StudioModelId = z.infer<typeof studioModelIdSchema>;

export const MINIMAX_H3_STUDIO_MODES = ['ref2va', 'fl2va', 't2va'] as const;
export const miniMaxH3StudioModeSchema = z.enum(MINIMAX_H3_STUDIO_MODES);
export type MiniMaxH3StudioMode = z.infer<typeof miniMaxH3StudioModeSchema>;

export const MINIMAX_H3_IMAGE_STUDIO_MODES = ['t2i', 'edit'] as const;
export const miniMaxH3ImageStudioModeSchema = z.enum(
  MINIMAX_H3_IMAGE_STUDIO_MODES,
);
export type MiniMaxH3ImageStudioMode = z.infer<
  typeof miniMaxH3ImageStudioModeSchema
>;

export const CHARACTER_STUDIO_TASKS = [
  'character-swap',
  'outfit-swap',
  'consistency',
  'extract-outfit',
] as const;
export const characterStudioTaskSchema = z.enum(CHARACTER_STUDIO_TASKS);
export type CharacterStudioTask = z.infer<typeof characterStudioTaskSchema>;

export const studioLoraSelectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'LoRA 文件名不能为空')
    .max(200, 'LoRA 文件名不能超过 200 个字符')
    .refine(
      (v) =>
        !v.includes('..') &&
        !v.startsWith('/') &&
        v.toLowerCase().endsWith('.safetensors'),
      'LoRA 文件名必须为合法 .safetensors 路径且不能包含 ..',
    ),
  strength: z.number().min(0).max(2).default(1.0),
  enabled: z.boolean().default(true),
});

export type StudioLoraSelection = z.infer<typeof studioLoraSelectionSchema>;

export const STUDIO_ASSET_KINDS = ['video', 'image'] as const;
export const studioAssetKindSchema = z.enum(STUDIO_ASSET_KINDS);
export type StudioAssetKind = z.infer<typeof studioAssetKindSchema>;

export const STUDIO_ASSET_ROLES = ['input', 'output'] as const;
export const studioAssetRoleSchema = z.enum(STUDIO_ASSET_ROLES);
export type StudioAssetRole = z.infer<typeof studioAssetRoleSchema>;

export const studioAssetSchema = z.object({
  id: z.string().uuid(),
  role: studioAssetRoleSchema,
  kind: studioAssetKindSchema,
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(100),
  sizeBytes: z.number().int().nonnegative(),
  relativePath: z.string().min(1).max(500),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  durationSec: z.number().nonnegative().optional(),
  fps: z.number().positive().optional(),
  hasAudio: z.boolean().optional(),
  createdAt: z.string(),
});

export type StudioAssetRecord = z.infer<typeof studioAssetSchema>;

export const publicStudioAssetSchema = studioAssetSchema
  .omit({ relativePath: true })
  .extend({
    url: z.string().min(1),
  });

export type PublicStudioAsset = z.infer<typeof publicStudioAssetSchema>;

export const miniMaxH3GenerateParamsSchema = z
  .object({
    modelId: z.literal('minimax-h3'),
    mode: miniMaxH3StudioModeSchema.default('ref2va'),
    prompt: z
      .string()
      .trim()
      .min(1, '请输入生成提示词')
      .max(2000, '提示词不能超过 2000 个字符'),
    width: z
      .number()
      .int()
      .min(256)
      .max(1920)
      .refine((v) => v % 32 === 0, '视频宽度必须为 32 的倍数')
      .default(896),
    height: z
      .number()
      .int()
      .min(256)
      .max(1920)
      .refine((v) => v % 32 === 0, '视频高度必须为 32 的倍数')
      .default(512),
    length: z
      .number()
      .int()
      .min(56)
      .max(362)
      .refine((v) => (v - 5) % 17 === 0, '帧数必须对齐 MiniMax-H3 的 17k+5 网格')
      .default(124),
    turboMode: z.enum(MINIMAX_H3_TURBO_MODES).default('turbo-4step'),
    attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
    refImageSize: z.enum(['match', 'max']).default('match'),
    seed: z.number().int().min(0).max(2_147_483_647).optional(),
    cfg: z.number().min(1).max(12).default(4.5),
    refAssetIds: z.array(z.string().uuid()).max(3).default([]),
    refVideoAssetIds: z.array(z.string().uuid()).max(3).default([]),
    keepRefVideoAudio: z.boolean().default(false),
    enableCharacterSwapLora: z.boolean().default(false),
    characterSwapLoraStrength: z.number().min(0).max(2).default(1.0),
    firstFrameAssetId: z.string().uuid().optional(),
    lastFrameAssetId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.mode === 'ref2va' &&
      data.refAssetIds.length === 0 &&
      data.refVideoAssetIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['refAssetIds'],
        message: 'Ref2VA 模式至少需要上传 1 张参考图或 1 段参考视频',
      });
    }
    if (data.mode === 'fl2va' && !data.firstFrameAssetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['firstFrameAssetId'],
        message: 'FL2VA 模式必须提供首帧图片',
      });
    }
  });

export type MiniMaxH3GenerateParams = z.infer<
  typeof miniMaxH3GenerateParamsSchema
>;

export const miniMaxH3ImageGenerateParamsSchema = z
  .object({
    modelId: z.literal('minimax-h3-image'),
    mode: miniMaxH3ImageStudioModeSchema.default('t2i'),
    prompt: z
      .string()
      .trim()
      .min(1, '请输入图片描述提示词')
      .max(4000, '提示词不能超过 4000 个字符'),
    width: z
      .number()
      .int()
      .refine(
        (v) => v === 0 || (v >= 512 && v <= 6400 && v % 32 === 0),
        '图片宽度必须为 0（自动匹配图 1）或 512~6400 且为 32 的倍数',
      )
      .default(2048),
    height: z
      .number()
      .int()
      .refine(
        (v) => v === 0 || (v >= 512 && v <= 6400 && v % 32 === 0),
        '图片高度必须为 0（自动匹配图 1）或 512~6400 且为 32 的倍数',
      )
      .default(2048),
    steps: z.number().int().min(1).max(30).default(6),
    shift: z.number().min(1).max(15).default(6),
    attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
    seed: z.number().int().min(0).max(2_147_483_647).optional(),
    refAssetIds: z.array(z.string().uuid()).max(16).default([]),
    characterTask: characterStudioTaskSchema.optional(),
    loras: z.array(studioLoraSelectionSchema).max(4).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'edit' && data.refAssetIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['refAssetIds'],
        message: '多图编辑模式至少需要上传 1 张主图或参考图',
      });
    }
    if ((data.width === 0) !== (data.height === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['width'],
        message: '自动匹配尺寸时宽高须同时设为 0',
      });
    }
  });

export type MiniMaxH3ImageGenerateParams = z.infer<
  typeof miniMaxH3ImageGenerateParamsSchema
>;

export const qwenImageEdit2511GenerateParamsSchema = z
  .object({
    modelId: z.literal('qwen-image-edit-2511'),
    mode: characterStudioTaskSchema.default('outfit-swap'),
    prompt: z
      .string()
      .trim()
      .min(1, '请输入编辑或一致性指令')
      .max(4000, '提示词不能超过 4000 个字符'),
    width: z
      .number()
      .int()
      .refine(
        (v) => v === 0 || (v >= 512 && v <= 2048 && v % 32 === 0),
        '输出宽度必须为 0（自动匹配底图）或 512~2048 且为 32 的倍数',
      )
      .default(0),
    height: z
      .number()
      .int()
      .refine(
        (v) => v === 0 || (v >= 512 && v <= 2048 && v % 32 === 0),
        '输出高度必须为 0（自动匹配底图）或 512~2048 且为 32 的倍数',
      )
      .default(0),
    steps: z.number().int().min(1).max(50).default(4),
    cfg: z.number().min(1).max(10).default(1.0),
    shift: z.number().min(1).max(10).default(3.1),
    attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
    seed: z.number().int().min(0).max(2_147_483_647).optional(),
    refAssetIds: z
      .array(z.string().uuid())
      .min(1, '请至少上传 1 张底图或主参考图')
      .max(3, 'Qwen-Image-Edit-2511 最多支持 3 张参考图槽位'),
    loras: z.array(studioLoraSelectionSchema).max(6).default([]),
  })
  .superRefine((data, ctx) => {
    if ((data.width === 0) !== (data.height === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['width'],
        message: '自动匹配底图尺寸时宽高须同时设为 0',
      });
    }
    if (
      (data.mode === 'character-swap' || data.mode === 'outfit-swap') &&
      data.refAssetIds.length < 2
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['refAssetIds'],
        message:
          data.mode === 'character-swap'
            ? '换人模式需要上传「底图场景」和「目标人物参考图」至少 2 张图片'
            : '换装模式需要上传「人物底图」和「服装参考图」至少 2 张图片',
      });
    }
  });

export type QwenImageEdit2511GenerateParams = z.infer<
  typeof qwenImageEdit2511GenerateParamsSchema
>;

export const studioGenerateParamsSchema = z.union([
  miniMaxH3GenerateParamsSchema,
  miniMaxH3ImageGenerateParamsSchema,
  qwenImageEdit2511GenerateParamsSchema,
]);

export type StudioGenerateParams = z.infer<typeof studioGenerateParamsSchema>;

export const createStudioJobRequestSchema = z
  .object({
    sessionName: sessionNameSchema,
    gpuModel: gpuModelSchema.optional(),
    modality: studioModalitySchema.default('video'),
    params: studioGenerateParamsSchema,
  })
  .superRefine((data, ctx) => {
    if (data.modality === 'video' && data.params.modelId !== 'minimax-h3') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['params', 'modelId'],
        message: '视频工作台仅支持视频模型插件（minimax-h3）',
      });
    }
    if (
      data.modality === 'image' &&
      data.params.modelId !== 'minimax-h3-image'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['params', 'modelId'],
        message: '图片工作台仅支持图片模型插件（minimax-h3-image）',
      });
    }
    if (
      data.modality === 'character' &&
      data.params.modelId !== 'qwen-image-edit-2511' &&
      data.params.modelId !== 'minimax-h3-image'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['params', 'modelId'],
        message:
          '换人/换装工作台仅支持 qwen-image-edit-2511 或 minimax-h3-image 引擎',
      });
    }
  });

export type CreateStudioJobRequest = z.infer<
  typeof createStudioJobRequestSchema
>;

export const STUDIO_JOB_STATUSES = [
  'queued',
  'uploading',
  'running',
  'downloading',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export const studioJobStatusSchema = z.enum(STUDIO_JOB_STATUSES);
export type StudioJobStatus = z.infer<typeof studioJobStatusSchema>;

export const studioJobSchema = z.object({
  id: z.string().uuid(),
  modality: studioModalitySchema,
  modelId: studioModelIdSchema,
  sessionName: z.string().min(1),
  gpuModel: gpuModelSchema.nullable().default(null),
  status: studioJobStatusSchema,
  progressText: z.string().default('等待调度'),
  promptId: z.string().optional(),
  usedSageAttention: z.boolean().default(false),
  fallbackNotice: z.string().optional(),
  params: studioGenerateParamsSchema,
  inputAssetIds: z.array(z.string().uuid()).default([]),
  outputAssetIds: z.array(z.string().uuid()).default([]),
  elapsedSec: z.number().nonnegative().optional(),
  errorMessage: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().optional(),
});

export type StudioJobRecord = z.infer<typeof studioJobSchema>;

export interface PublicStudioJob
  extends Omit<StudioJobRecord, 'inputAssetIds' | 'outputAssetIds'> {
  inputAssets: PublicStudioAsset[];
  outputAssets: PublicStudioAsset[];
}

export const studioStoreFileSchema = z.object({
  schemaVersion: z.literal(1),
  assets: z.array(studioAssetSchema),
  jobs: z.array(studioJobSchema),
});

export type StudioStoreFile = z.infer<typeof studioStoreFileSchema>;

export const studioRuntimePrepareRequestSchema = z.object({
  sessionName: sessionNameSchema,
  gpuModel: gpuModelSchema.optional(),
  modelId: studioModelIdSchema.default('minimax-h3'),
  workflow: z.enum(MINIMAX_H3_WORKFLOWS).default('ref2va'),
  turboMode: z.enum(MINIMAX_H3_TURBO_MODES).default('turbo-4step'),
  enableCharacterSwapLora: z.boolean().default(true),
  quantPreset: z.enum(MINIMAX_H3_IMAGE_QUANT_PRESETS).default('auto'),
  promptEnhancer: z.enum(MINIMAX_H3_IMAGE_PROMPT_ENHANCERS).default('none'),
  qwenQuantPreset: z.enum(QWEN_EDIT_2511_QUANT_PRESETS).default('auto'),
  enableLightningLora: z.boolean().default(true),
  enableHeadSwapLora: z.boolean().default(true),
  enableMultiAngleLora: z.boolean().default(true),
  enableExtractOutfitLora: z.boolean().default(true),
  attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
  useDriveCache: z.boolean().default(false),
  force: z.boolean().default(false),
  driveModelDir: driveModelDirSchema.optional(),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).optional(),
});

export type StudioRuntimePrepareRequest = z.infer<
  typeof studioRuntimePrepareRequestSchema
>;

export const studioRuntimeCancelRequestSchema = z.object({
  sessionName: sessionNameSchema,
});

export type StudioRuntimeCancelRequest = z.infer<
  typeof studioRuntimeCancelRequestSchema
>;

export const studioTunnelRequestSchema = z.object({
  sessionName: sessionNameSchema,
});

export type StudioTunnelRequest = z.infer<typeof studioTunnelRequestSchema>;

export const studioDriveMountRequestSchema = z
  .object({
    action: z.enum(['start', 'confirm', 'cancel']),
    sessionName: sessionNameSchema.optional(),
    mountId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'start' && !data.sessionName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sessionName'],
        message: '启动 Google Drive 挂载必须指定 sessionName',
      });
    }
    if (data.action === 'confirm' && !data.mountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mountId'],
        message: '确认 Google Drive 挂载必须提供 mountId',
      });
    }
  });

export type StudioDriveMountRequest = z.infer<
  typeof studioDriveMountRequestSchema
>;

export interface StudioDriveMountResponse {
  state: 'mounted' | 'awaiting_confirm' | 'cancelled' | 'error';
  mountId?: string;
  sessionName?: string;
  authUrl?: string;
  message: string;
}

export interface StudioTunnelStatus {
  sessionName: string;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  localPort: number | null;
  localUrl: string | null;
  comfyReady: boolean;
  mode: 'real' | 'mock';
  error?: string;
  updatedAt: string;
}

export interface StudioRuntimeSnapshot {
  sessionName: string | null;
  preparedModelId?: StudioModelId | null;
  mode: 'real' | 'mock';
  prepareState: 'idle' | 'preparing' | 'ready' | 'error';
  stageText: string;
  progressPercent: number;
  logTail: string[];
  driveMounted: boolean | null;
  tunnel: StudioTunnelStatus | null;
  comfyReady: boolean;
  comfyUrl: string | null;
  gpuModel: string | null;
  availableModels: {
    unets: string[];
    clips: string[];
    vaes: string[];
    loras: string[];
  } | null;
  updatedAt: string;
}

export interface StudioWorkspaceDescriptor {
  modality: StudioModality;
  label: string;
  status: 'ready' | 'planned';
  description: string;
  defaultModelId: StudioModelId | null;
}

export interface StudioModelDescriptor {
  id: StudioModelId;
  modality: StudioModality;
  name: string;
  subtitle: string;
  status: 'ready' | 'planned';
  deploymentTemplateId:
    | 'minimax-h3'
    | 'minimax-h3-image'
    | 'qwen-image-edit-2511';
  supportedModes: string[];
  recommendedGpus: string[];
  description: string;
}

export interface StudioCatalogResponse {
  workspaces: StudioWorkspaceDescriptor[];
  models: StudioModelDescriptor[];
}
