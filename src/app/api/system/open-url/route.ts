import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  externalUrlRequestSchema,
  openExternalUrlOnHost,
  parseSafeExternalUrl,
} from '@/server/system/open-external-url';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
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

    const result = await openExternalUrlOnHost(safeUrl);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
