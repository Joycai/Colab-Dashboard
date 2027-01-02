import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';
import { pickLocalFolder } from '@/server/system/pick-folder';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const result = await pickLocalFolder();
    if (result.cancelled) {
      return errorJson('INVALID_INPUT', '已取消选择目录', 400);
    }
    return okJson({ path: result.path });
  } catch (err) {
    return handleAdapterError(err);
  }
}
