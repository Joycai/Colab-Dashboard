import { z } from 'zod';
import { publicStudioAssetSchema } from '@/lib/schemas/studio';

export const DIRECTOR_ASSET_CATEGORIES = [
  'characters',
  'scenes',
  'props',
  'factions',
  'concepts',
] as const;
export const directorAssetCategorySchema = z.enum(DIRECTOR_ASSET_CATEGORIES);
export type DirectorAssetCategory = z.infer<typeof directorAssetCategorySchema>;

export const projectMediaKindSchema = z.enum(['image', 'video', 'model']);
export type ProjectMediaKind = z.infer<typeof projectMediaKindSchema>;

export const projectMediaFileSchema = z.object({
  relPath: z.string().min(1).max(1000),
  name: z.string().min(1).max(255),
  group: z.string().max(255),
  kind: projectMediaKindSchema,
  ext: z.string().min(1).max(20),
  sizeBytes: z.number().int().nonnegative(),
  updatedAt: z.string(),
  url: z.string().min(1),
});
export type ProjectMediaFile = z.infer<typeof projectMediaFileSchema>;

export const promptAnchorSnippetSchema = z.object({
  label: z.string().min(1).max(200),
  text: z.string().min(1).max(4000),
});
export type PromptAnchorSnippet = z.infer<typeof promptAnchorSnippetSchema>;

export const projectReferenceEntitySchema = z.object({
  id: z.string().min(1).max(200),
  category: directorAssetCategorySchema,
  displayName: z.string().min(1).max(200),
  status: z.string().max(60),
  notes: z.string().max(1000),
  specRelPath: z.string().nullable(),
  specContent: z.string(),
  heightMeters: z.number().positive().nullable(),
  promptAnchors: z.array(promptAnchorSnippetSchema),
  images: z.array(projectMediaFileSchema),
});
export type ProjectReferenceEntity = z.infer<typeof projectReferenceEntitySchema>;

export const vec3TupleSchema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3Tuple = z.infer<typeof vec3TupleSchema>;

export const blenderCameraNoteSchema = z.object({
  name: z.string().min(1).max(200),
  focalLengthMm: z.number().min(8).max(300),
  position: vec3TupleSchema,
  target: vec3TupleSchema,
  note: z.string().max(500),
  source: z.enum(['camera_notes', 'blend', 'custom']),
});
export type BlenderCameraNote = z.infer<typeof blenderCameraNoteSchema>;

export const projectPrevisModelSchema = z.object({
  relPath: z.string().min(1).max(1000),
  name: z.string().min(1).max(255),
  format: z.enum(['glb', 'gltf', 'obj', 'blend']),
  sizeBytes: z.number().int().nonnegative(),
  url: z.string().min(1),
});
export type ProjectPrevisModel = z.infer<typeof projectPrevisModelSchema>;

export const projectPrevisEntrySchema = z.object({
  id: z.string().min(1).max(200),
  scope: z.enum(['scenes', 'shots', 'assets']),
  displayName: z.string().min(1).max(200),
  models: z.array(projectPrevisModelSchema),
  renders: z.array(projectMediaFileSchema),
  cameraNotesRelPath: z.string().nullable(),
  cameras: z.array(blenderCameraNoteSchema),
});
export type ProjectPrevisEntry = z.infer<typeof projectPrevisEntrySchema>;

export const projectCharacterLockSchema = z.object({
  assetId: z.string().min(1).max(200),
  displayName: z.string().min(1).max(200),
  promptAnchor: z.string(),
  avoidNotes: z.string(),
});
export type ProjectCharacterLock = z.infer<typeof projectCharacterLockSchema>;

export const projectStyleBibleSchema = z.object({
  relPath: z.string().nullable(),
  rawMarkdown: z.string(),
  visualStyleAnchors: z.string(),
  globalNegativePrompt: z.string(),
  characterLocks: z.array(projectCharacterLockSchema),
});
export type ProjectStyleBible = z.infer<typeof projectStyleBibleSchema>;

export const directorShotItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  sceneId: z.string().max(200).default(''),
  characterIds: z.array(z.string().max(200)).default([]),
  framingAndMotion: z.string().max(300).default(''),
  durationSec: z.number().min(1).max(60).default(5),
  summary: z.string().max(1000).default(''),
  previsStatus: z.string().max(40).default('todo'),
  promptStatus: z.string().max(40).default('todo'),
  outputStatus: z.string().max(40).default('todo'),
  prompt: z.string().max(4000).default(''),
  negativePrompt: z.string().max(4000).default(''),
  refRelPaths: z.array(z.string().max(1000)).default([]),
  firstFrameRelPath: z.string().max(1000).nullable().default(null),
  lastFrameRelPath: z.string().max(1000).nullable().default(null),
  activeCameraName: z.string().max(200).nullable().default(null),
});
export type DirectorShotItem = z.infer<typeof directorShotItemSchema>;

export const directorProjectSummarySchema = z.object({
  id: z.string().min(8).max(64),
  name: z.string().min(1).max(200),
  rootPath: z.string().min(1).max(2000),
  lastOpenedAt: z.string(),
  exists: z.boolean(),
});
export type DirectorProjectSummary = z.infer<typeof directorProjectSummarySchema>;

export const directorProjectDetailSchema = z.object({
  summary: directorProjectSummarySchema,
  layoutMode: z.enum(['standard', 'generic']),
  projectBrief: z.string(),
  storyScript: z.string(),
  styleBible: projectStyleBibleSchema,
  references: z.object({
    characters: z.array(projectReferenceEntitySchema),
    scenes: z.array(projectReferenceEntitySchema),
    props: z.array(projectReferenceEntitySchema),
    factions: z.array(projectReferenceEntitySchema),
    concepts: z.array(projectReferenceEntitySchema),
  }),
  previs3d: z.array(projectPrevisEntrySchema),
  outputs: z.object({
    dailies: z.array(projectMediaFileSchema),
    selected: z.array(projectMediaFileSchema),
    edits: z.array(projectMediaFileSchema),
  }),
  shots: z.array(directorShotItemSchema),
  customCameras: z.array(blenderCameraNoteSchema),
  stats: z.object({
    characterCount: z.number().int().nonnegative(),
    sceneCount: z.number().int().nonnegative(),
    modelCount: z.number().int().nonnegative(),
    shotCount: z.number().int().nonnegative(),
    outputCount: z.number().int().nonnegative(),
  }),
});
export type DirectorProjectDetail = z.infer<typeof directorProjectDetailSchema>;

export const directorWorkspaceStateSchema = z.object({
  activeProjectId: z.string().nullable(),
  recentProjects: z.array(directorProjectSummarySchema),
});
export type DirectorWorkspaceState = z.infer<typeof directorWorkspaceStateSchema>;

export const openDirectorProjectRequestSchema = z.object({
  rootPath: z.string().trim().min(1, '请输入视频项目目录路径').max(2000),
});

export const saveDirectorProjectStateRequestSchema = z.object({
  shots: z.array(directorShotItemSchema).max(500),
  customCameras: z.array(blenderCameraNoteSchema).max(200).default([]),
  syncShotListMd: z.boolean().default(false),
});

export const convertBlendRequestSchema = z.object({
  relPath: z
    .string()
    .trim()
    .min(1, '请指定 .blend 文件相对路径')
    .max(1000)
    .refine((v) => v.toLowerCase().endsWith('.blend'), '仅支持转换 .blend 文件'),
});

export const convertBlendResultSchema = z.object({
  cacheKey: z.string().regex(/^[a-f0-9]{24}$/),
  glbUrl: z.string().min(1),
  cameras: z.array(blenderCameraNoteSchema),
  cached: z.boolean(),
});
export type ConvertBlendResult = z.infer<typeof convertBlendResultSchema>;

export const stageDirectorAssetRequestSchema = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('project_file'),
    relPath: z.string().trim().min(1).max(1000),
  }),
  z.object({
    source: z.literal('previs_snapshot'),
    dataUrl: z
      .string()
      .min(32)
      .max(25 * 1024 * 1024)
      .refine((v) => v.startsWith('data:image/png;base64,'), '仅支持 PNG 截帧'),
    filename: z.string().trim().min(1).max(120).default('previs_snapshot.png'),
    saveToProjectSubdir: z.string().trim().max(300).optional(),
  }),
]);

export const saveDirectorDailyRequestSchema = z.object({
  assetId: z.string().uuid(),
  shotId: z.string().trim().max(120).optional(),
  label: z.string().trim().max(80).optional(),
});

export const blenderStatusSchema = z.object({
  available: z.boolean(),
  path: z.string().nullable(),
  version: z.string().nullable(),
});
export type BlenderStatus = z.infer<typeof blenderStatusSchema>;

// ===== MCP Server & Tool Call Contracts =====

export const MCP_TRANSPORTS = ['stdio', 'streamable-http', 'sse'] as const;
export const mcpTransportSchema = z.enum(MCP_TRANSPORTS);
export type McpTransportType = z.infer<typeof mcpTransportSchema>;

export const mcpOutputKindSchema = z.enum(['image', 'video', 'auto']);
export type McpOutputKind = z.infer<typeof mcpOutputKindSchema>;

export const mcpDiscoveredToolSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  inputSchema: z.record(z.unknown()).default({}),
});
export type McpDiscoveredTool = z.infer<typeof mcpDiscoveredToolSchema>;

export const FORBIDDEN_MCP_ENV_KEYS = new Set([
  'PATH',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'NODE_OPTIONS',
  'PYTHONPATH',
  'PYTHONSTARTUP',
  'ENV',
  'BASH_ENV',
]);

const MCP_ENV_KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const MCP_HEADER_KEY_REGEX = /^[A-Za-z0-9-]{1,128}$/;

function validateMcpRecordMap(
  record: Record<string, string> | undefined,
  kind: 'env' | 'headers',
  ctx: z.RefinementCtx,
): void {
  if (!record) return;
  const entries = Object.entries(record);
  if (entries.length > 64) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [kind],
      message: `${kind === 'env' ? '环境变量' : '请求头'}数量不能超过 64 项`,
    });
    return;
  }
  for (const [rawKey, val] of entries) {
    const key = rawKey.trim();
    if (!key) continue;
    if (kind === 'env') {
      if (!MCP_ENV_KEY_REGEX.test(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['env'],
          message: `非法的环境变量名：${key}`,
        });
      } else if (FORBIDDEN_MCP_ENV_KEYS.has(key.toUpperCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['env'],
          message: `出于安全考虑，禁止覆盖环境变量：${key}`,
        });
      }
    } else if (!MCP_HEADER_KEY_REGEX.test(key) || /[\r\n]/.test(val)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['headers'],
        message: `非法的 HTTP 请求头：${key}`,
      });
    }
  }
}

const mcpServerConfigBaseSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  transport: mcpTransportSchema,
  command: z.string().trim().max(500).optional(),
  args: z.array(z.string().max(1000)).max(64).default([]),
  cwd: z.string().trim().max(2000).optional(),
  env: z.record(z.string().max(4000)).default({}),
  url: z.string().trim().max(2000).optional(),
  headers: z.record(z.string().max(4000)).default({}),
  defaultOutputKind: mcpOutputKindSchema.default('auto'),
  timeoutMs: z.number().int().min(5_000).max(600_000).default(180_000),
  cachedTools: z.array(mcpDiscoveredToolSchema).default([]),
  lastTestedAt: z.string().nullable().default(null),
  lastError: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const mcpServerConfigSchema = mcpServerConfigBaseSchema.superRefine(
  (data, ctx) => {
    validateMcpRecordMap(data.env, 'env', ctx);
    validateMcpRecordMap(data.headers, 'headers', ctx);
    if (data.transport === 'stdio') {
      if (!data.command || data.command.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['command'],
          message: 'Stdio 模式必须填写启动命令',
        });
      }
    } else if (!data.url || !/^https?:\/\/\S+$/i.test(data.url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['url'],
        message: 'HTTP / SSE 模式必须填写合法的 http:// 或 https:// 地址',
      });
    }
  },
);
export type McpServerConfig = z.infer<typeof mcpServerConfigSchema>;

export const maskedKeyValueSchema = z.object({
  key: z.string(),
  maskedValue: z.string(),
  hasValue: z.boolean(),
});
export type MaskedKeyValue = z.infer<typeof maskedKeyValueSchema>;

export const publicMcpServerConfigSchema = mcpServerConfigBaseSchema
  .omit({ env: true, headers: true })
  .extend({
    envKeys: z.array(maskedKeyValueSchema),
    headerKeys: z.array(maskedKeyValueSchema),
  });
export type PublicMcpServerConfig = z.infer<typeof publicMcpServerConfigSchema>;

export const SECRET_KEEP_SENTINEL = '__KEEP__';

const mcpBaseInputSchema = z.object({
  name: z.string().trim().min(1, '请输入 MCP 服务名称').max(120),
  enabled: z.boolean().default(true),
  transport: mcpTransportSchema,
  command: z.string().trim().max(500).optional(),
  args: z.array(z.string().max(1000)).max(64).default([]),
  cwd: z.string().trim().max(2000).optional(),
  env: z.record(z.string().max(4000)).optional(),
  url: z.string().trim().max(2000).optional(),
  headers: z.record(z.string().max(4000)).optional(),
  defaultOutputKind: mcpOutputKindSchema.default('auto'),
  timeoutMs: z.number().int().min(5_000).max(600_000).default(180_000),
});

export const createMcpServerRequestSchema = mcpBaseInputSchema.superRefine(
  (data, ctx) => {
    validateMcpRecordMap(data.env, 'env', ctx);
    validateMcpRecordMap(data.headers, 'headers', ctx);
    if (data.transport === 'stdio') {
      if (!data.command || data.command.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['command'],
          message: 'Stdio 模式必须填写启动命令（如 npx / uvx / python）',
        });
      }
      if (data.command && /[;&|`$\r\n]/.test(data.command)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['command'],
          message: '启动命令不能包含 shell 特殊控制字符',
        });
      }
    } else {
      if (!data.url || !/^https?:\/\/\S+$/i.test(data.url)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['url'],
          message: 'HTTP / SSE 模式必须填写合法的 http:// 或 https:// 地址',
        });
      }
    }
  },
);
export type CreateMcpServerRequest = z.infer<typeof createMcpServerRequestSchema>;

export const updateMcpServerRequestSchema = mcpBaseInputSchema.partial().superRefine(
  (data, ctx) => {
    validateMcpRecordMap(data.env, 'env', ctx);
    validateMcpRecordMap(data.headers, 'headers', ctx);
    if (data.command && /[;&|`$\r\n]/.test(data.command)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['command'],
        message: '启动命令不能包含 shell 特殊控制字符',
      });
    }
    if (data.url !== undefined && data.url !== '' && !/^https?:\/\/\S+$/i.test(data.url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['url'],
        message: 'URL 必须以 http:// 或 https:// 开头',
      });
    }
  },
);
export type UpdateMcpServerRequest = z.infer<typeof updateMcpServerRequestSchema>;

export const mcpImageBindingSchema = z.object({
  fieldName: z.string().trim().min(1).max(120),
  isArray: z.boolean().optional(),
  encoding: z.enum(['local_path', 'data_uri', 'base64']).default('data_uri'),
  source: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('project_file'),
      projectId: z.string().min(8).max(64),
      relPath: z.string().min(1).max(1000),
    }),
    z.object({
      type: z.literal('studio_asset'),
      assetId: z.string().uuid(),
    }),
  ]),
});
export type McpImageBinding = z.infer<typeof mcpImageBindingSchema>;

export const mcpCallRequestSchema = z.object({
  serverId: z.string().uuid(),
  toolName: z.string().trim().min(1).max(200),
  args: z.record(z.unknown()).default({}),
  imageBindings: z.array(mcpImageBindingSchema).max(20).default([]),
  saveToProject: z
    .object({
      projectId: z.string().min(8).max(64),
      shotId: z.string().trim().max(120).optional(),
      targetDir: z.enum(['dailies']).default('dailies'),
    })
    .optional(),
});
export type McpCallRequest = z.infer<typeof mcpCallRequestSchema>;

export const mcpCallResultSchema = z.object({
  serverId: z.string().uuid(),
  serverName: z.string(),
  toolName: z.string(),
  elapsedSec: z.number().nonnegative(),
  isError: z.boolean(),
  textOutputs: z.array(z.string()),
  outputAssets: z.array(publicStudioAssetSchema),
  savedProjectFiles: z.array(projectMediaFileSchema),
});
export type McpCallResult = z.infer<typeof mcpCallResultSchema>;

// ===== Google Flow Relay & AI Story Continuation Contracts =====

export const directorLlmModeSchema = z.enum(['colab-llm', 'openai-compatible']);
export type DirectorLlmMode = z.infer<typeof directorLlmModeSchema>;

export const directorLlmConfigSchema = z.object({
  mode: directorLlmModeSchema.default('colab-llm'),
  baseUrl: z
    .string()
    .trim()
    .max(2000)
    .default('https://generativelanguage.googleapis.com/v1beta/openai'),
  model: z.string().trim().max(200).default('gemini-2.5-flash'),
  apiKey: z.string().max(2000).default(''),
  supportsVision: z.boolean().default(true),
});
export type DirectorLlmConfig = z.infer<typeof directorLlmConfigSchema>;

export const publicDirectorLlmConfigSchema = directorLlmConfigSchema
  .omit({ apiKey: true })
  .extend({
    hasApiKey: z.boolean(),
    maskedApiKey: z.string(),
  });
export type PublicDirectorLlmConfig = z.infer<
  typeof publicDirectorLlmConfigSchema
>;

export const updateDirectorLlmConfigRequestSchema = z
  .object({
    mode: directorLlmModeSchema.optional(),
    baseUrl: z.string().trim().max(2000).optional(),
    model: z.string().trim().max(200).optional(),
    apiKey: z.string().max(2000).optional(),
    supportsVision: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.baseUrl !== undefined &&
      data.baseUrl !== '' &&
      !/^https?:\/\/\S+$/i.test(data.baseUrl)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['baseUrl'],
        message: 'LLM API Base URL 必须以 http:// 或 https:// 开头',
      });
    }
  });
export type UpdateDirectorLlmConfigRequest = z.infer<
  typeof updateDirectorLlmConfigRequestSchema
>;

export const downloadCandidateSchema = z.object({
  filename: z.string().min(1).max(255),
  sizeBytes: z.number().int().nonnegative(),
  updatedAt: z.string(),
  ext: z.string().min(1).max(20),
  kind: z.enum(['video', 'image']),
});
export type DownloadCandidate = z.infer<typeof downloadCandidateSchema>;

export const directorContinuationOptionSchema = z.object({
  id: z.string().min(1).max(60),
  title: z.string().min(1).max(160),
  transitionType: z
    .enum(['extend', 'cut', 'reverse-shot', 'new-scene'])
    .default('extend'),
  storyBeat: z.string().min(1).max(2000),
  cameraAndMotion: z.string().max(1000).default(''),
  flowVideoPrompt: z.string().min(1).max(4000),
  flowVideoPromptZh: z.string().max(2000).default(''),
  referenceImagePrompt: z.string().max(4000).default(''),
  recommendedFlowMode: z
    .enum(['extend', 'frames_to_video', 'ingredients_to_video'])
    .default('frames_to_video'),
  recommendedRefsNote: z.string().max(500).default(''),
});
export type DirectorContinuationOption = z.infer<
  typeof directorContinuationOptionSchema
>;

export const directorContinuationRequestSchema = z.object({
  projectId: z.string().min(8).max(64),
  clipRelPath: z.string().max(1000).optional(),
  clipSummary: z
    .string()
    .trim()
    .min(1, '请简述当前 Flow 片段发生了什么')
    .max(3000),
  directionHint: z.string().trim().max(2000).optional(),
  characterIds: z.array(z.string().max(200)).max(12).default([]),
  sceneId: z.string().max(200).optional(),
  extractedFrameAssetIds: z.array(z.string().uuid()).max(3).default([]),
  sendFramesToVision: z.boolean().default(false),
  llmMode: directorLlmModeSchema.default('colab-llm'),
  colabSessionName: z.string().trim().max(120).optional(),
  optionCount: z.number().int().min(1).max(4).default(3),
});
export type DirectorContinuationRequest = z.infer<
  typeof directorContinuationRequestSchema
>;

export const directorContinuationResponseSchema = z.object({
  model: z.string(),
  usedVisionFrames: z.boolean(),
  latencyMs: z.number().nonnegative(),
  options: z.array(directorContinuationOptionSchema),
  rawContent: z.string(),
});
export type DirectorContinuationResponse = z.infer<
  typeof directorContinuationResponseSchema
>;

export const revealFilesRequestSchema = z.object({
  projectId: z.string().min(8).max(64),
  relPaths: z.array(z.string().max(1000)).max(6).default([]),
  assetIds: z.array(z.string().uuid()).max(6).default([]),
});
export type RevealFilesRequest = z.infer<typeof revealFilesRequestSchema>;
