import { z } from 'zod';
import {
  type AcceleratorType,
  acceleratorTypeSchema,
  GPU_MODELS,
  sessionNameSchema,
  TPU_MODELS,
} from './common';
import { deploymentConfigSchema } from './deployment';

export const SINGLE_SHAPE_MODELS = ['L4', 'V5E1', 'V6E1'] as const;

export function isSingleShapeModel(model?: string | null): boolean {
  if (!model) return false;
  const upper = model.trim().toUpperCase();
  return (SINGLE_SHAPE_MODELS as readonly string[]).includes(upper);
}

const optionalSessionPrefixSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed === '' ? undefined : trimmed;
  })
  .pipe(sessionNameSchema.optional());

export const instancePresetSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z
      .string()
      .trim()
      .min(1, '模板名称不能为空')
      .max(60, '模板名称不能超过 60 个字符'),
    description: z
      .string()
      .trim()
      .max(200, '说明不能超过 200 个字符')
      .default(''),
    sessionNamePrefix: sessionNameSchema.optional(),
    acceleratorType: acceleratorTypeSchema,
    acceleratorModel: z.string().trim().nullable(),
    highMem: z.boolean().default(false),
    pinned: z.boolean().default(false),
    isDefault: z.boolean().default(false),
    deployment: deploymentConfigSchema.optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .superRefine((val, ctx) => {
    normalizeAndValidateHardware(
      {
        acceleratorType: val.acceleratorType,
        acceleratorModel: val.acceleratorModel,
        highMem: val.highMem,
      },
      ctx,
    );
  });

export type InstancePreset = z.infer<typeof instancePresetSchema>;

export const presetsFileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  presets: z.array(instancePresetSchema),
  dismissedBuiltins: z.array(z.string().min(1).max(64)).optional(),
});

export type PresetsFile = z.infer<typeof presetsFileSchema>;

function normalizeAndValidateHardware(
  val: {
    acceleratorType: AcceleratorType;
    acceleratorModel?: string | null;
    highMem?: boolean;
  },
  ctx: z.RefinementCtx,
): { acceleratorModel: string | null; highMem: boolean } {
  const rawModel = val.acceleratorModel?.trim() ?? '';
  const upperModel = rawModel.toUpperCase();

  if (val.acceleratorType === 'cpu') {
    if (upperModel && upperModel !== 'CPU' && upperModel !== 'NONE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acceleratorModel'],
        message: 'CPU 模板不能指定 GPU 或 TPU 加速器型号',
      });
    }
    return {
      acceleratorModel: null,
      highMem: Boolean(val.highMem),
    };
  }

  if (val.acceleratorType === 'gpu') {
    if (
      !upperModel ||
      !GPU_MODELS.includes(upperModel as (typeof GPU_MODELS)[number])
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acceleratorModel'],
        message: `GPU 型号必须是 ${GPU_MODELS.join(', ')} 之一`,
      });
      return { acceleratorModel: null, highMem: false };
    }
    return {
      acceleratorModel: upperModel,
      highMem: isSingleShapeModel(upperModel) ? false : Boolean(val.highMem),
    };
  }

  if (
    !upperModel ||
    !TPU_MODELS.includes(upperModel as (typeof TPU_MODELS)[number])
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['acceleratorModel'],
      message: `TPU 型号必须是 ${TPU_MODELS.join(', ')} 之一`,
    });
    return { acceleratorModel: null, highMem: false };
  }

  return {
    acceleratorModel: upperModel,
    highMem: false,
  };
}

export const createPresetInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, '模板名称不能为空')
      .max(60, '模板名称不能超过 60 个字符'),
    description: z
      .string()
      .trim()
      .max(200, '说明不能超过 200 个字符')
      .default(''),
    sessionNamePrefix: optionalSessionPrefixSchema,
    acceleratorType: acceleratorTypeSchema,
    acceleratorModel: z.string().trim().nullable().optional().default(null),
    highMem: z.boolean().default(false),
    pinned: z.boolean().default(false),
    deployment: deploymentConfigSchema.nullable().optional(),
  })
  .transform((val, ctx) => {
    const hw = normalizeAndValidateHardware(val, ctx);
    const deployment = val.deployment ?? undefined;
    if (deployment && val.acceleratorType !== 'gpu') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deployment'],
        message: '部署模板仅支持 GPU 加速器',
      });
    }
    return {
      ...val,
      acceleratorModel: hw.acceleratorModel,
      highMem: hw.highMem,
      deployment,
    };
  });

export type CreatePresetInput = z.infer<typeof createPresetInputSchema>;

export const updatePresetInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, '模板名称不能为空')
      .max(60, '模板名称不能超过 60 个字符')
      .optional(),
    description: z
      .string()
      .trim()
      .max(200, '说明不能超过 200 个字符')
      .optional(),
    sessionNamePrefix: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined) return undefined;
        if (val === null) return null;
        const trimmed = val.trim();
        return trimmed === '' ? null : trimmed;
      })
      .pipe(z.union([sessionNameSchema, z.null()]).optional()),
    acceleratorType: acceleratorTypeSchema.optional(),
    acceleratorModel: z.string().trim().nullable().optional(),
    highMem: z.boolean().optional(),
    pinned: z.boolean().optional(),
    deployment: deploymentConfigSchema.nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.acceleratorType !== undefined) {
      normalizeAndValidateHardware(
        {
          acceleratorType: val.acceleratorType,
          acceleratorModel: val.acceleratorModel ?? null,
          highMem: val.highMem,
        },
        ctx,
      );
    }
    if (
      val.deployment &&
      val.acceleratorType !== undefined &&
      val.acceleratorType !== 'gpu'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deployment'],
        message: '部署模板仅支持 GPU 加速器',
      });
    }
  });

export type UpdatePresetInput = z.infer<typeof updatePresetInputSchema>;
export { normalizeAndValidateHardware };
