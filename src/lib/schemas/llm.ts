import { z } from 'zod';
import { sessionNameSchema } from '@/lib/schemas/common';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';

export const llmRuntimePrepareRequestSchema = z.object({
  sessionName: sessionNameSchema,
  gpuModel: z.string().trim().max(32).nullable().optional(),
  useDriveCache: z.boolean().default(true),
  force: z.boolean().default(false),
  config: hfGgufLlmDeploymentConfigSchema.default(
    DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  ),
});

export type LlmRuntimePrepareRequest = z.infer<
  typeof llmRuntimePrepareRequestSchema
>;

export const llmRuntimeCancelRequestSchema = z.object({
  sessionName: sessionNameSchema,
});

export type LlmRuntimeCancelRequest = z.infer<
  typeof llmRuntimeCancelRequestSchema
>;

export const llmTunnelRequestSchema = z.object({
  sessionName: sessionNameSchema,
  action: z.enum(['connect', 'disconnect']),
  remotePort: z.number().int().min(1024).max(65535).default(18080),
  localPort: z.number().int().min(1024).max(65535).default(8080),
});

export type LlmTunnelRequest = z.infer<typeof llmTunnelRequestSchema>;

export const llmTunnelStatusSchema = z.object({
  sessionName: sessionNameSchema,
  status: z.enum(['disconnected', 'connecting', 'connected', 'error']),
  localPort: z.number().int().min(1024).max(65535),
  remotePort: z.number().int().min(1024).max(65535),
  localUrl: z.string(),
  baseUrl: z.string(),
  portFallback: z.boolean(),
  serverReady: z.boolean(),
  loadedModels: z.array(z.string()),
  mode: z.enum(['real', 'mock']),
  error: z.string().optional(),
  updatedAt: z.string(),
});

export type LlmTunnelStatus = z.infer<typeof llmTunnelStatusSchema>;

export const llmRuntimeSnapshotSchema = z.object({
  sessionName: z.string().nullable(),
  mode: z.enum(['real', 'mock']),
  prepareState: z.enum(['idle', 'preparing', 'ready', 'error']),
  stageText: z.string(),
  progressPercent: z.number().min(0).max(100),
  logTail: z.array(z.string()),
  driveMounted: z.boolean(),
  useDriveCache: z.boolean(),
  gpuModel: z.string().nullable(),
  config: hfGgufLlmDeploymentConfigSchema,
  tunnel: llmTunnelStatusSchema.nullable(),
  serverReady: z.boolean(),
  baseUrl: z.string().nullable(),
  modelAlias: z.string(),
  apiKeyRequired: z.boolean(),
  apiKey: z.string().nullable(),
  loadedModels: z.array(z.string()),
  updatedAt: z.string(),
});

export type LlmRuntimeSnapshot = z.infer<typeof llmRuntimeSnapshotSchema>;

export const llmChatRequestSchema = z.object({
  sessionName: sessionNameSchema,
  model: z.string().trim().min(1).max(120).optional(),
  systemPrompt: z.string().trim().max(4000).optional(),
  prompt: z
    .string()
    .trim()
    .min(1, '请输入测试消息')
    .max(8000, '测试消息不能超过 8000 个字符'),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(16).max(4096).default(512),
});

export type LlmChatRequest = z.infer<typeof llmChatRequestSchema>;

export const llmChatResponseSchema = z.object({
  model: z.string(),
  content: z.string(),
  reasoningContent: z.string().nullable().optional(),
  finishReason: z.string().nullable().optional(),
  latencyMs: z.number(),
  usage: z
    .object({
      promptTokens: z.number(),
      completionTokens: z.number(),
      totalTokens: z.number(),
    })
    .optional(),
  tokensPerSecond: z.number().nullable().optional(),
});

export type LlmChatResponse = z.infer<typeof llmChatResponseSchema>;
