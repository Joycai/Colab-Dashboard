import { z } from 'zod';
import { sessionNameSchema } from './common';

export const authStateEnum = z.enum([
  'authenticated',
  'unauthenticated',
  'expired',
  'cli_unavailable',
  'unknown',
]);

export const authStatusSchema = z.object({
  status: authStateEnum,
  accountHint: z.string().nullable(),
  authProvider: z.string().nullable(),
  expiresIn: z.string().nullable(),
  checkedAt: z.string(),
  message: z.string().optional(),
});

export type AuthStatusResult = z.infer<typeof authStatusSchema>;

export const authLoginStartSchema = z.object({
  action: z.literal('start').default('start'),
});

export const authLoginSubmitSchema = z.object({
  action: z.literal('submit'),
  loginId: z.string().uuid('无效的登录会话 ID'),
  code: z
    .string()
    .trim()
    .min(1, '请粘贴 Google 授权码')
    .max(512, '授权码长度超出限制')
    .refine((val) => !/[\r\n\0]/.test(val), '授权码不能包含换行符或空字符'),
});

export const authLoginCancelSchema = z.object({
  action: z.literal('cancel'),
  loginId: z.string().uuid('无效的登录会话 ID').optional(),
});

export const authLoginRequestSchema = z.discriminatedUnion('action', [
  authLoginStartSchema,
  authLoginSubmitSchema,
  authLoginCancelSchema,
]);

export type AuthLoginRequest = z.infer<typeof authLoginRequestSchema>;

export const authLoginResponseSchema = z.object({
  state: z.enum([
    'awaiting_code',
    'already_authenticated',
    'completed',
    'cancelled',
  ]),
  loginId: z.string().uuid().optional(),
  authUrl: z.string().url().optional(),
  expiresAt: z.string().optional(),
  cliCommand: z.string(),
  message: z.string(),
});

export type AuthLoginResponse = z.infer<typeof authLoginResponseSchema>;

export const authLogoutRequestSchema = z.object({
  confirm: z.literal(true, {
    errorMap: () => ({ message: '退出登录必须传入 confirm: true 二次确认标识' }),
  }),
});

export type AuthLogoutRequest = z.infer<typeof authLogoutRequestSchema>;

export const authGcpRequestSchema = z.object({
  sessionName: sessionNameSchema.optional(),
});

export type AuthGcpRequest = z.infer<typeof authGcpRequestSchema>;

export const authGcpResponseSchema = z.object({
  started: z.boolean(),
  interactiveRequired: z.boolean(),
  command: z.string(),
  message: z.string(),
});

export type AuthGcpResponse = z.infer<typeof authGcpResponseSchema>;
