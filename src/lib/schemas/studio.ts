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
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

export const STUDIO_MODALITIES = ['video', 'image'] as const;
export const studioModalitySchema = z.enum(STUDIO_MODALITIES);
export type StudioModality = z.infer<typeof studioModalitySchema>;

export const STUDIO_MODEL_IDS = ['minimax-h3', 'minimax-h3-image'] as const;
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
    firstFrameAssetId: z.string().uuid().optional(),
    lastFrameAssetId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'ref2va' && data.refAssetIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['refAssetIds'],
        message: 'Ref2VA 模式至少需要上传 1 张参考图',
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

export const studioGenerateParamsSchema = z.union([
  miniMaxH3GenerateParamsSchema,
  miniMaxH3ImageGenerateParamsSchema,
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
  quantPreset: z.enum(MINIMAX_H3_IMAGE_QUANT_PRESETS).default('auto'),
  promptEnhancer: z.enum(MINIMAX_H3_IMAGE_PROMPT_ENHANCERS).default('none'),
  attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
  useDriveCache: z.boolean().default(false),
  driveModelDir: driveModelDirSchema.optional(),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).optional(),
});

export type StudioRuntimePrepareRequest = z.infer<
  typeof studioRuntimePrepareRequestSchema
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
  deploymentTemplateId: 'minimax-h3' | 'minimax-h3-image';
  supportedModes: Array<MiniMaxH3StudioMode | MiniMaxH3ImageStudioMode>;
  recommendedGpus: string[];
  description: string;
}

export interface StudioCatalogResponse {
  workspaces: StudioWorkspaceDescriptor[];
  models: StudioModelDescriptor[];
}
