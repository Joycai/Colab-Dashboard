import { openDirectorProjectRequestSchema } from '@/lib/schemas/director';
import {
  openProjectDirectory,
  readWorkspaceState,
} from '@/server/director/project-store';
import { scanDirectorProject } from '@/server/director/project-scanner';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const workspace = await readWorkspaceState();
    return okJson(workspace);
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

    const validated = openDirectorProjectRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的项目目录路径',
        400,
      );
    }

    const summary = await openProjectDirectory(validated.data.rootPath);
    const detail = await scanDirectorProject(summary);
    return okJson(detail, 200);
  } catch (err) {
    return handleAdapterError(err);
  }
}
