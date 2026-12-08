import { z } from 'zod';

export const cliDiscoverySourceSchema = z.enum([
  'custom',
  'env',
  'path',
  'fallback',
  'mock',
]);

export const cliModeSchema = z.enum(['real', 'mock']);
export const cliHealthStatusSchema = z.enum(['ready', 'missing', 'error']);

export const cliStatusSchema = z.object({
  installed: z.boolean(),
  status: cliHealthStatusSchema,
  mode: cliModeSchema,
  binaryPath: z.string().nullable(),
  source: cliDiscoverySourceSchema.nullable(),
  customCliPath: z.string().nullable(),
  version: z.string().nullable(),
  supportedCommands: z.array(z.string()),
  checkedAt: z.string(),
  error: z.string().optional(),
  installCommands: z.object({
    uv: z.string(),
    pip: z.string(),
    upgrade: z.string(),
  }),
});

export type CliStatusResult = z.infer<typeof cliStatusSchema>;

export const cliConfigPatchSchema = z.object({
  customCliPath: z
    .string()
    .trim()
    .max(1024, 'CLI 路径不能超过 1024 个字符')
    .nullable()
    .transform((val) => (val === '' ? null : val))
    .refine(
      (val) => val === null || !/[\r\n\0]/.test(val),
      'CLI 路径不能包含换行符或空字符',
    ),
});

export type CliConfigPatchInput = z.infer<typeof cliConfigPatchSchema>;
