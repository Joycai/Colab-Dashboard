import { getColabAdapter } from '@/server/colab/adapter';
import { handleAdapterError, okJson } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = await getColabAdapter().getAuthStatus();
    return okJson(status);
  } catch (err) {
    return handleAdapterError(err);
  }
}
