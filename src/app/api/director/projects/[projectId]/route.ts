import {
  forgetProject,
  getRegisteredProject,
  resolveProjectRoot,
} from '@/server/director/project-store';
import { scanDirectorProject } from '@/server/director/project-scanner';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const summary = await getRegisteredProject(projectId);
    if (!summary) {
      return errorJson('SESSION_NOT_FOUND', '未找到已注册的视频项目', 404);
    }
    const realRoot = await resolveProjectRoot(projectId);
    const detail = await scanDirectorProject({
      ...summary,
      rootPath: realRoot,
      exists: true,
    });
    return okJson(detail);
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { projectId } = await context.params;
    const removed = await forgetProject(projectId);
    if (!removed) {
      return errorJson('SESSION_NOT_FOUND', '未找到对应的最近项目记录', 404);
    }
    return okJson({ removed: true });
  } catch (err) {
    return handleAdapterError(err);
  }
}
