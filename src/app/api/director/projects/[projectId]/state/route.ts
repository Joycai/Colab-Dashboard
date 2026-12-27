import { saveDirectorProjectStateRequestSchema } from '@/lib/schemas/director';
import {
  resolveProjectRoot,
  writeProjectState,
} from '@/server/director/project-store';
import { syncShotListMarkdown } from '@/server/director/project-scanner';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { projectId } = await context.params;
    const projectRoot = await resolveProjectRoot(projectId);

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = saveDirectorProjectStateRequestSchema.safeParse(
      parsedBody.body,
    );
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的项目状态数据',
        400,
      );
    }

    const saved = await writeProjectState(projectId, {
      shots: validated.data.shots,
      customCameras: validated.data.customCameras,
    });

    let syncedRelPath: string | null = null;
    if (validated.data.syncShotListMd) {
      syncedRelPath = await syncShotListMarkdown(
        projectRoot,
        validated.data.shots,
      );
    }

    return okJson({ ...saved, syncedRelPath });
  } catch (err) {
    return handleAdapterError(err);
  }
}
