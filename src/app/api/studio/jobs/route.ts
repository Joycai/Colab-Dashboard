import {
  createStudioJobRequestSchema,
  studioModalitySchema,
} from '@/lib/schemas/studio';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { listPublicJobs } from '@/server/studio/asset-store';
import { submitStudioJob } from '@/server/studio/job-runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawModality = url.searchParams.get('modality');
    let modality;
    if (rawModality) {
      const valid = studioModalitySchema.safeParse(rawModality);
      if (!valid.success) {
        return errorJson('INVALID_INPUT', '不支持的工作台模态类型', 400);
      }
      modality = valid.data;
    }

    const jobs = await listPublicJobs({ modality, limit: 60 });
    return okJson(jobs);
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

    const validated = createStudioJobRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的生成任务参数',
        400,
      );
    }

    const job = await submitStudioJob(validated.data);
    return okJson(job, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
