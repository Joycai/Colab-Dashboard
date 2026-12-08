import { cliConfigPatchSchema } from '@/lib/schemas/cli';
import { getColabAdapter } from '@/server/colab/adapter';
import { validateExecutablePath } from '@/server/colab/locator';
import { writeSettings } from '@/server/config/settings-store';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = cliConfigPatchSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的 CLI 配置参数',
        400,
      );
    }

    const { customCliPath } = validated.data;
    let normalizedPath: string | null = null;

    if (customCliPath !== null) {
      const check = await validateExecutablePath(customCliPath);
      if (!check.valid) {
        return errorJson('INVALID_INPUT', check.reason, 400);
      }
      normalizedPath = check.normalizedPath;
    }

    await writeSettings({ customCliPath: normalizedPath });
    const status = await getColabAdapter().getCliStatus();
    return okJson(status);
  } catch (err) {
    return handleAdapterError(err);
  }
}
