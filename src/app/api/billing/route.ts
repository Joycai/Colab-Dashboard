import { getColabAdapter } from '@/server/colab/adapter';
import {
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const result = await getColabAdapter().openBilling();
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
