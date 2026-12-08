import { z } from 'zod';

export const computeUsageSchema = z.object({
  remainingUnits: z.number().nullable(),
  burnRatePerHour: z.number().nullable(),
  activeAssignments: z.number().int().nullable(),
  planLabel: z.string().nullable(),
  parseStatus: z.enum(['ok', 'degraded']),
  rawSummary: z.string(),
  checkedAt: z.string(),
});

export type ComputeUsageResult = z.infer<typeof computeUsageSchema>;

export const billingResponseSchema = z.object({
  url: z.string().url(),
  openedInBrowser: z.boolean(),
  message: z.string(),
});

export type BillingResponse = z.infer<typeof billingResponseSchema>;
