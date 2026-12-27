import {
  externalUrlRequestSchema,
  openExternalUrlOnHost,
  parseSafeExternalUrl,
} from '@/server/system/open-external-url';
import {
  errorJson,
  guardSameOrigin,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;

  const validated = externalUrlRequestSchema.safeParse(parsedBody.body);
  if (!validated.success) {
    return errorJson(
      'INVALID_INPUT',
      validated.error.issues[0]?.message ?? '无效的链接参数',
      400,
    );
  }

  let safeUrl: string;
  try {
    safeUrl = parseSafeExternalUrl(validated.data.url);
  } catch (err) {
    return errorJson(
      'INVALID_INPUT',
      err instanceof Error ? err.message : '链接地址不合法',
      400,
    );
  }

  try {
    const result = await openExternalUrlOnHost(safeUrl);
    return okJson(result);
  } catch (err) {
    return errorJson(
      'INTERNAL_ERROR',
      err instanceof Error ? `无法打开系统浏览器：${err.message}` : '无法打开系统浏览器',
      500,
    );
  }
}
