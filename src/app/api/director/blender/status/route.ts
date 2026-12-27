import { detectBlenderBinary } from '@/server/director/blender-bridge';
import { handleAdapterError, okJson } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = await detectBlenderBinary();
    return okJson(status);
  } catch (err) {
    return handleAdapterError(err);
  }
}
