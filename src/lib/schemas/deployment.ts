import { z } from 'zod';

export const DEPLOYMENT_TEMPLATE_IDS = [
  'minimax-h3',
  'minimax-h3-image',
  'qwen-image-edit-2511',
  'hf-gguf-llm',
] as const;
export const MINIMAX_H3_WORKFLOWS = ['fl2va', 'ref2va'] as const;
export const MINIMAX_H3_IMAGE_WORKFLOWS = ['t2i', 'edit'] as const;
export const MINIMAX_H3_IMAGE_QUANT_PRESETS = [
  'auto',
  'bf16',
  'int8_convrot',
  'w4a8',
] as const;
export const MINIMAX_H3_IMAGE_PROMPT_ENHANCERS = [
  'none',
  'qwen3.5-9b',
  'qwen3.8-27b-pe',
] as const;
export const QWEN_EDIT_2511_QUANT_PRESETS = [
  'auto',
  'fp8mixed',
  'int8_convrot',
  'bf16',
] as const;
export const QWEN_EDIT_2511_DEFAULT_TASKS = [
  'character-swap',
  'outfit-swap',
  'consistency',
  'extract-outfit',
] as const;
export const MINIMAX_H3_TURBO_MODES = [
  'turbo-8step',
  'turbo-4step',
  'base-30step',
] as const;
export const DRIVE_CACHE_MODES = ['nvme-sync', 'drive-symlink'] as const;
export const MINIMAX_H3_ATTENTION_MODES = [
  'scoped-sage',
  'sdpa-flash',
] as const;
export const MINIMAX_H3_EXPOSURE_MODES = [
  'ssh-tunnel',
  'cloudflared',
] as const;

export const HF_GGUF_QUANT_PREFERENCES = [
  'auto',
  'Q8_0',
  'Q6_K',
  'Q5_K_M',
  'Q4_K_M',
  'IQ4_XS',
  'Q3_K_M',
  'custom',
] as const;
export const LLM_KV_CACHE_TYPES = ['q8_0', 'f16', 'q4_0'] as const;
export const LLM_MOE_OFFLOAD_MODES = ['auto', 'none', 'cpu-experts'] as const;
export const LLM_EXPOSURE_MODES = ['ssh-tunnel', 'cloudflared'] as const;

export type DeploymentTemplateId = (typeof DEPLOYMENT_TEMPLATE_IDS)[number];
export type MiniMaxH3Workflow = (typeof MINIMAX_H3_WORKFLOWS)[number];
export type MiniMaxH3ImageWorkflow = (typeof MINIMAX_H3_IMAGE_WORKFLOWS)[number];
export type MiniMaxH3ImageQuantPreset =
  (typeof MINIMAX_H3_IMAGE_QUANT_PRESETS)[number];
export type MiniMaxH3ImagePromptEnhancer =
  (typeof MINIMAX_H3_IMAGE_PROMPT_ENHANCERS)[number];
export type QwenImageEdit2511QuantPreset =
  (typeof QWEN_EDIT_2511_QUANT_PRESETS)[number];
export type QwenImageEdit2511Task =
  (typeof QWEN_EDIT_2511_DEFAULT_TASKS)[number];
export type MiniMaxH3TurboMode = (typeof MINIMAX_H3_TURBO_MODES)[number];
export type DriveCacheMode = (typeof DRIVE_CACHE_MODES)[number];
export type MiniMaxH3AttentionMode =
  (typeof MINIMAX_H3_ATTENTION_MODES)[number];
export type MiniMaxH3ExposureMode = (typeof MINIMAX_H3_EXPOSURE_MODES)[number];

export type HfGgufQuantPreference = (typeof HF_GGUF_QUANT_PREFERENCES)[number];
export type LlmKvCacheType = (typeof LLM_KV_CACHE_TYPES)[number];
export type LlmMoeOffloadMode = (typeof LLM_MOE_OFFLOAD_MODES)[number];
export type LlmExposureMode = (typeof LLM_EXPOSURE_MODES)[number];

export const DEFAULT_DRIVE_MODEL_DIR =
  '/content/drive/MyDrive/colab-models/minimax-h3';

export const DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR =
  '/content/drive/MyDrive/colab-models/minimax-h3-image';

export const DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR =
  '/content/drive/MyDrive/colab-models/qwen-image-edit-2511';

export const DEFAULT_LLM_DRIVE_MODEL_DIR =
  '/content/drive/MyDrive/colab-models/llm';

const DRIVE_PATH_REGEX =
  /^\/content\/drive\/MyDrive(?:\/[a-zA-Z0-9._-]+){1,8}$/;

const HF_REPO_ID_REGEX = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const GGUF_FILENAME_REGEX = /^[a-zA-Z0-9._/-]+$/;
const LLM_MODEL_ALIAS_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/;

export const driveModelDirSchema = z
  .string()
  .trim()
  .regex(
    DRIVE_PATH_REGEX,
    'Google Drive 模型目录必须位于 /content/drive/MyDrive/ 下，且仅允许字母、数字、点、下划线和连字符（最多 8 级子目录）',
  )
  .refine(
    (value) =>
      value
        .split('/')
        .every((segment) => segment !== '.' && segment !== '..'),
    'Google Drive 模型目录不能包含相对路径片段（. 或 ..）',
  );

export const hfRepoIdSchema = z
  .string()
  .trim()
  .min(3, 'Hugging Face 仓库 ID 不能为空（格式：owner/repo）')
  .max(120, 'Hugging Face 仓库 ID 不能超过 120 个字符')
  .regex(
    HF_REPO_ID_REGEX,
    'Hugging Face 仓库 ID 必须是 owner/repo 格式（仅允许字母、数字、点、下划线和连字符）',
  )
  .refine(
    (value) => !value.includes('..'),
    'Hugging Face 仓库 ID 不能包含连续点号（..）',
  );

const validGgufFilenameSchema = z
  .string()
  .max(180, 'GGUF 文件路径不能超过 180 个字符')
  .regex(
    GGUF_FILENAME_REGEX,
    'GGUF 文件名仅允许字母、数字、点、下划线、斜杠和连字符',
  )
  .refine(
    (value) =>
      !value.startsWith('/') &&
      value
        .split('/')
        .every((segment) => segment.length > 0 && segment !== '.' && segment !== '..'),
    'GGUF 文件路径不能以斜杠开头或包含相对路径片段（. 或 ..）',
  )
  .refine(
    (value) => value.toLowerCase().endsWith('.gguf'),
    '文件名必须以 .gguf 结尾',
  );

export const optionalGgufFileSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed === '' ? undefined : trimmed;
  })
  .pipe(validGgufFilenameSchema.optional());

export const llmModelAliasSchema = z
  .string()
  .trim()
  .min(1, '模型别名不能为空')
  .max(80, '模型别名不能超过 80 个字符')
  .regex(
    LLM_MODEL_ALIAS_REGEX,
    '模型别名必须以字母或数字开头，仅允许字母、数字、点、下划线、冒号或连字符',
  );

export const miniMaxH3DeploymentConfigSchema = z.object({
  templateId: z.literal('minimax-h3'),
  workflow: z.enum(MINIMAX_H3_WORKFLOWS).default('fl2va'),
  driveModelDir: driveModelDirSchema.default(DEFAULT_DRIVE_MODEL_DIR),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).default('nvme-sync'),
  turboMode: z.enum(MINIMAX_H3_TURBO_MODES).default('turbo-8step'),
  enableCharacterSwapLora: z.boolean().default(false),
  attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('scoped-sage'),
  enableAdaptiveCache: z.boolean().default(true),
  enableClipCache: z.boolean().default(true),
  enableTorchCompile: z.boolean().default(false),
  enableHfTransfer: z.boolean().default(true),
  exposureMode: z.enum(MINIMAX_H3_EXPOSURE_MODES).default('ssh-tunnel'),
});

export const miniMaxH3ImageDeploymentConfigSchema = z.object({
  templateId: z.literal('minimax-h3-image'),
  workflow: z.enum(MINIMAX_H3_IMAGE_WORKFLOWS).default('t2i'),
  quantPreset: z.enum(MINIMAX_H3_IMAGE_QUANT_PRESETS).default('auto'),
  promptEnhancer: z.enum(MINIMAX_H3_IMAGE_PROMPT_ENHANCERS).default('none'),
  driveModelDir: driveModelDirSchema.default(
    DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
  ),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).default('nvme-sync'),
  attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
  enableClipCache: z.boolean().default(true),
  enableTorchCompile: z.boolean().default(false),
  enableHfTransfer: z.boolean().default(true),
  exposureMode: z.enum(MINIMAX_H3_EXPOSURE_MODES).default('ssh-tunnel'),
});

export const qwenImageEdit2511DeploymentConfigSchema = z.object({
  templateId: z.literal('qwen-image-edit-2511'),
  defaultTask: z.enum(QWEN_EDIT_2511_DEFAULT_TASKS).default('outfit-swap'),
  quantPreset: z.enum(QWEN_EDIT_2511_QUANT_PRESETS).default('auto'),
  enableLightningLora: z.boolean().default(true),
  enableHeadSwapLora: z.boolean().default(true),
  enableMultiAngleLora: z.boolean().default(true),
  enableExtractOutfitLora: z.boolean().default(true),
  driveModelDir: driveModelDirSchema.default(
    DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
  ),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).default('nvme-sync'),
  attentionMode: z.enum(MINIMAX_H3_ATTENTION_MODES).default('sdpa-flash'),
  enableHfTransfer: z.boolean().default(true),
  exposureMode: z.enum(MINIMAX_H3_EXPOSURE_MODES).default('ssh-tunnel'),
});

export const hfGgufLlmDeploymentConfigSchema = z.object({
  templateId: z.literal('hf-gguf-llm'),
  hfRepoId: hfRepoIdSchema.default('AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF'),
  quantPreference: z.enum(HF_GGUF_QUANT_PREFERENCES).default('auto'),
  customGgufFile: optionalGgufFileSchema,
  mmprojFile: optionalGgufFileSchema,
  modelAlias: llmModelAliasSchema.default('qwen4-35b-a3b-uncensored'),
  ctxSize: z.number().int().min(2048).max(131072).default(16384),
  kvCacheType: z.enum(LLM_KV_CACHE_TYPES).default('q8_0'),
  enableFlashAttention: z.boolean().default(true),
  enableJinja: z.boolean().default(true),
  moeOffloadMode: z.enum(LLM_MOE_OFFLOAD_MODES).default('auto'),
  driveModelDir: driveModelDirSchema.default(DEFAULT_LLM_DRIVE_MODEL_DIR),
  driveCacheMode: z.enum(DRIVE_CACHE_MODES).default('nvme-sync'),
  enableHfTransfer: z.boolean().default(true),
  remotePort: z.number().int().min(1024).max(65535).default(18080),
  localPort: z.number().int().min(1024).max(65535).default(8080),
  requireApiKey: z.boolean().default(false),
  exposureMode: z.enum(LLM_EXPOSURE_MODES).default('ssh-tunnel'),
});

export const deploymentConfigSchema = z.discriminatedUnion('templateId', [
  miniMaxH3DeploymentConfigSchema,
  miniMaxH3ImageDeploymentConfigSchema,
  qwenImageEdit2511DeploymentConfigSchema,
  hfGgufLlmDeploymentConfigSchema,
]);

export type MiniMaxH3DeploymentConfig = z.infer<
  typeof miniMaxH3DeploymentConfigSchema
>;
export type MiniMaxH3ImageDeploymentConfig = z.infer<
  typeof miniMaxH3ImageDeploymentConfigSchema
>;
export type QwenImageEdit2511DeploymentConfig = z.infer<
  typeof qwenImageEdit2511DeploymentConfigSchema
>;
export type HfGgufLlmDeploymentConfig = z.infer<
  typeof hfGgufLlmDeploymentConfigSchema
>;
export type DeploymentConfig = z.infer<typeof deploymentConfigSchema>;

export const DEFAULT_MINIMAX_H3_DEPLOYMENT: MiniMaxH3DeploymentConfig = {
  templateId: 'minimax-h3',
  workflow: 'fl2va',
  driveModelDir: DEFAULT_DRIVE_MODEL_DIR,
  driveCacheMode: 'drive-symlink',
  turboMode: 'turbo-8step',
  enableCharacterSwapLora: false,
  attentionMode: 'scoped-sage',
  enableAdaptiveCache: true,
  enableClipCache: true,
  enableTorchCompile: false,
  enableHfTransfer: true,
  exposureMode: 'ssh-tunnel',
};

export const DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT: MiniMaxH3ImageDeploymentConfig =
  {
    templateId: 'minimax-h3-image',
    workflow: 't2i',
    quantPreset: 'auto',
    promptEnhancer: 'none',
    driveModelDir: DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    attentionMode: 'sdpa-flash',
    enableClipCache: true,
    enableTorchCompile: false,
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  };

export const DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT: QwenImageEdit2511DeploymentConfig =
  {
    templateId: 'qwen-image-edit-2511',
    defaultTask: 'outfit-swap',
    quantPreset: 'auto',
    enableLightningLora: true,
    enableHeadSwapLora: true,
    enableMultiAngleLora: true,
    enableExtractOutfitLora: true,
    driveModelDir: DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    attentionMode: 'sdpa-flash',
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  };

export const DEFAULT_HF_GGUF_LLM_DEPLOYMENT: HfGgufLlmDeploymentConfig = {
  templateId: 'hf-gguf-llm',
  hfRepoId: 'AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF',
  quantPreference: 'auto',
  customGgufFile: undefined,
  mmprojFile: undefined,
  modelAlias: 'qwen4-35b-a3b-uncensored',
  ctxSize: 16384,
  kvCacheType: 'q8_0',
  enableFlashAttention: true,
  enableJinja: true,
  moeOffloadMode: 'auto',
  driveModelDir: DEFAULT_LLM_DRIVE_MODEL_DIR,
  driveCacheMode: 'nvme-sync',
  enableHfTransfer: true,
  remotePort: 18080,
  localPort: 8080,
  requireApiKey: false,
  exposureMode: 'ssh-tunnel',
};

export const DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT: HfGgufLlmDeploymentConfig =
  {
    templateId: 'hf-gguf-llm',
    hfRepoId: 'mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF',
    quantPreference: 'auto',
    customGgufFile: undefined,
    mmprojFile: undefined,
    modelAlias: 'gemma-4-31b-abliterated',
    ctxSize: 32768,
    kvCacheType: 'q8_0',
    enableFlashAttention: true,
    enableJinja: true,
    moeOffloadMode: 'none',
    driveModelDir: DEFAULT_LLM_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    enableHfTransfer: true,
    remotePort: 18080,
    localPort: 8080,
    requireApiKey: false,
    exposureMode: 'ssh-tunnel',
  };

export const DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT: HfGgufLlmDeploymentConfig =
  {
    templateId: 'hf-gguf-llm',
    hfRepoId: 'mradermacher/gemma-4-26B-A4B-it-abliterated-GGUF',
    quantPreference: 'auto',
    customGgufFile: undefined,
    mmprojFile: undefined,
    modelAlias: 'gemma-4-26b-a4b-abliterated',
    ctxSize: 32768,
    kvCacheType: 'q8_0',
    enableFlashAttention: true,
    enableJinja: true,
    moeOffloadMode: 'auto',
    driveModelDir: DEFAULT_LLM_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    enableHfTransfer: true,
    remotePort: 18080,
    localPort: 8080,
    requireApiKey: false,
    exposureMode: 'ssh-tunnel',
  };

export const DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT: HfGgufLlmDeploymentConfig =
  {
    templateId: 'hf-gguf-llm',
    hfRepoId: 'mradermacher/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF',
    quantPreference: 'auto',
    customGgufFile: undefined,
    mmprojFile: undefined,
    modelAlias: 'gemma-4-26b-a4b-heretic',
    ctxSize: 32768,
    kvCacheType: 'q8_0',
    enableFlashAttention: true,
    enableJinja: true,
    moeOffloadMode: 'auto',
    driveModelDir: DEFAULT_LLM_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    enableHfTransfer: true,
    remotePort: 18080,
    localPort: 8080,
    requireApiKey: false,
    exposureMode: 'ssh-tunnel',
  };
