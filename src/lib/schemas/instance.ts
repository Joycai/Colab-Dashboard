import { z } from 'zod';
import {
  acceleratorTypeSchema,
  GPU_MODELS,
  TPU_MODELS,
  sessionNameSchema,
} from './common';

export const instanceStatusEnum = z.enum([
  'running',
  'idle',
  'busy',
  'provisioning',
  'stopping',
  'failed',
  'unknown',
]);

export const colabInstanceSchema = z.object({
  sessionName: z.string(),
  endpoint: z.string(),
  status: instanceStatusEnum,
  acceleratorType: acceleratorTypeSchema,
  acceleratorModel: z.string().nullable(),
  highMem: z.boolean(),
  machineShape: z.string().nullable(),
  variant: z.string().nullable(),
  lastExecution: z.string().optional(),
  rawDetails: z.string().optional(),
  creationStartedAt: z.string().optional(),
  creationMessage: z.string().optional(),
  creationError: z.string().optional(),
  presetId: z.string().optional(),
});

export type ColabInstance = z.infer<typeof colabInstanceSchema>;

export const instanceDetailSchema = colabInstanceSchema.extend({
  connectUrl: z.string().url().nullable().optional(),
});

export type InstanceDetail = z.infer<typeof instanceDetailSchema>;

const optionalSessionNameSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed === '' ? undefined : trimmed;
  })
  .pipe(sessionNameSchema.optional());

export const createInstanceInputSchema = z
  .object({
    sessionName: optionalSessionNameSchema,
    acceleratorType: acceleratorTypeSchema,
    acceleratorModel: z.string().trim().nullable().optional(),
    highMem: z.boolean().default(false),
    async: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    const model = val.acceleratorModel?.trim().toUpperCase() ?? '';
    if (val.acceleratorType === 'cpu') {
      if (model && model !== 'CPU' && model !== 'NONE') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['acceleratorModel'],
          message: 'CPU 实例不能指定 GPU 或 TPU 加速器型号',
        });
      }
      return;
    }

    if (val.acceleratorType === 'gpu') {
      if (!model || !GPU_MODELS.includes(model as (typeof GPU_MODELS)[number])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['acceleratorModel'],
          message: `GPU 型号必须是 ${GPU_MODELS.join(', ')} 之一`,
        });
      }
      return;
    }

    if (val.acceleratorType === 'tpu') {
      if (!model || !TPU_MODELS.includes(model as (typeof TPU_MODELS)[number])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['acceleratorModel'],
          message: `TPU 型号必须是 ${TPU_MODELS.join(', ')} 之一`,
        });
      }
    }
  });

export type CreateInstanceInput = {
  sessionName?: string;
  acceleratorType: 'cpu' | 'gpu' | 'tpu';
  acceleratorModel?: string | null;
  highMem: boolean;
};

export const createInstanceFromPresetSchema = z.object({
  presetId: z.string().trim().min(1, '模板 ID 不能为空').max(64),
  sessionName: optionalSessionNameSchema,
  acceleratorModel: z.string().trim().nullable().optional(),
  highMem: z.boolean().optional(),
  async: z.boolean().optional(),
});

export const createInstanceRequestSchema = z.union([
  createInstanceFromPresetSchema,
  createInstanceInputSchema,
]);

export type CreateInstanceRequest = z.infer<typeof createInstanceRequestSchema>;

export const deleteInstanceRequestSchema = z.object({
  confirm: z.literal(true, {
    errorMap: () => ({ message: '销毁实例必须传入 confirm: true 二次确认标识' }),
  }),
});

export type DeleteInstanceRequest = z.infer<typeof deleteInstanceRequestSchema>;

export const adoptInstanceRequestSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(1, '实例端点不能为空')
    .max(128, '实例端点长度不能超过 128 个字符')
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/,
      '非法的 Colab 实例端点格式',
    ),
  sessionName: sessionNameSchema,
});

export type AdoptInstanceInput = z.infer<typeof adoptInstanceRequestSchema>;
