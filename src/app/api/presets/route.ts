import { createPresetInputSchema } from '@/lib/schemas/preset';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { createPreset, listPresets } from '@/server/presets/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const presets = await listPresets();
    return okJson(presets);
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = createPresetInputSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '预设模板参数校验失败',
        400,
      );
    }

    const created = await createPreset(validated.data);
    return okJson(created, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
