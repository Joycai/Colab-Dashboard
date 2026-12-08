import { getStudioCatalog } from '@/lib/studio/registry';
import { handleAdapterError, okJson } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return okJson(getStudioCatalog());
  } catch (err) {
    return handleAdapterError(err);
  }
}
