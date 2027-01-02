import { randomUUID } from 'node:crypto';
import { GPU_MODELS, sessionNameSchema } from '@/lib/schemas/common';
import {
  type CreateInstanceInput,
  createInstanceInputSchema,
  createInstanceRequestSchema,
} from '@/lib/schemas/instance';
import { isSingleShapeModel } from '@/lib/schemas/preset';
import { getColabAdapter } from '@/server/colab/adapter';
import {
  reconcileAndMergeCreationTasks,
  startAsyncInstanceCreation,
} from '@/server/colab/creation-manager';
import { ColabAdapterError } from '@/server/colab/errors';
import { resolveReadyColabBinary } from '@/server/colab/real-adapter';
import { getServerEnv } from '@/server/config/env';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { getPresetById } from '@/server/presets/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function buildDefaultSessionName(prefix?: string): string {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 4);
  const base = prefix && sessionNameSchema.safeParse(prefix).success ? prefix : 'colab';
  const candidate = `${base.slice(0, 58)}-${suffix}`;
  return sessionNameSchema.parse(candidate);
}

export async function GET() {
  try {
    const liveInstances = await getColabAdapter().listInstances();
    return okJson(reconcileAndMergeCreationTasks(liveInstances));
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

    const validated = createInstanceRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '创建实例参数校验失败',
        400,
      );
    }

    let resolvedInput: CreateInstanceInput;
    let presetId: string | undefined;
    const payload = validated.data;

    if ('presetId' in payload) {
      presetId = payload.presetId;
      const preset = await getPresetById(payload.presetId);
      if (!preset) {
        return errorJson(
          'SESSION_NOT_FOUND',
          `未找到预设模板 '${payload.presetId}'`,
          404,
        );
      }

      if (
        payload.acceleratorModel !== undefined &&
        payload.acceleratorModel !== null &&
        payload.acceleratorModel !== ''
      ) {
        if (preset.acceleratorType !== 'gpu') {
          return errorJson(
            'INVALID_INPUT',
            '仅 GPU 模板支持覆盖指定显卡型号',
            400,
          );
        }
        const upperOverride = payload.acceleratorModel.trim().toUpperCase();
        if (
          !GPU_MODELS.includes(upperOverride as (typeof GPU_MODELS)[number])
        ) {
          return errorJson(
            'INVALID_INPUT',
            `GPU 型号必须是 ${GPU_MODELS.join(', ')} 之一`,
            400,
          );
        }
        resolvedInput = {
          sessionName:
            payload.sessionName ??
            buildDefaultSessionName(preset.sessionNamePrefix),
          acceleratorType: 'gpu',
          acceleratorModel: upperOverride,
          highMem: isSingleShapeModel(upperOverride)
            ? false
            : (payload.highMem ?? preset.highMem),
        };
      } else {
        const resolvedModel = preset.acceleratorModel ?? undefined;
        const resolvedHighMem =
          preset.acceleratorType === 'tpu' || isSingleShapeModel(resolvedModel)
            ? false
            : (payload.highMem ?? preset.highMem);

        resolvedInput = {
          sessionName:
            payload.sessionName ??
            buildDefaultSessionName(preset.sessionNamePrefix),
          acceleratorType: preset.acceleratorType,
          acceleratorModel: resolvedModel,
          highMem: resolvedHighMem,
        };
      }
    } else {
      resolvedInput = {
        sessionName: payload.sessionName ?? buildDefaultSessionName('colab'),
        acceleratorType: payload.acceleratorType,
        acceleratorModel: payload.acceleratorModel ?? undefined,
        highMem: payload.highMem,
      };
    }

    const validatedResolved = createInstanceInputSchema.safeParse(resolvedInput);
    if (!validatedResolved.success) {
      return errorJson(
        'INVALID_INPUT',
        validatedResolved.error.issues[0]?.message ?? '实例硬件参数校验失败',
        400,
      );
    }
    resolvedInput = validatedResolved.data;

    if (payload.async === true) {
      const { cliMode } = getServerEnv();
      const adapter = getColabAdapter();

      if (cliMode === 'mock') {
        const auth = await adapter.getAuthStatus();
        if (auth.status !== 'authenticated') {
          throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
        }
        const provisioning = startAsyncInstanceCreation({
          mode: 'mock',
          input: resolvedInput,
          presetId,
          onMockComplete: async (inp) => {
            await adapter.createInstance(inp);
          },
        });
        return okJson(provisioning, 202);
      }

      const { binaryPath } = await resolveReadyColabBinary();
      const provisioning = startAsyncInstanceCreation({
        mode: 'real',
        input: resolvedInput,
        presetId,
        binaryPath,
      });
      return okJson(provisioning, 202);
    }

    const created = await getColabAdapter().createInstance(resolvedInput);
    return okJson(created, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
