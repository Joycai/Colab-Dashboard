import 'server-only';
import { randomUUID } from 'node:crypto';
import { GPU_MODELS, sessionNameSchema } from '@/lib/schemas/common';
import {
  type ColabInstance,
  type CreateInstanceInput,
  type CreateInstanceRequest,
  createInstanceInputSchema,
} from '@/lib/schemas/instance';
import { isSingleShapeModel } from '@/lib/schemas/preset';
import { getServerEnv } from '@/server/config/env';
import { getPresetById } from '@/server/presets/store';
import { getColabAdapter } from './adapter';
import { startAsyncInstanceCreation } from './creation-manager';
import { ColabAdapterError } from './errors';
import { resolveReadyColabBinary } from './real-adapter';

function buildDefaultSessionName(prefix?: string): string {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 4);
  const base =
    prefix && sessionNameSchema.safeParse(prefix).success ? prefix : 'colab';
  const candidate = `${base.slice(0, 58)}-${suffix}`;
  return sessionNameSchema.parse(candidate);
}

/**
 * Resolves preset + optional GPU overrides, validates the final hardware spec,
 * and launches either a synchronous or asynchronous Colab instance creation.
 */
export async function createInstanceFromRequest(
  payload: CreateInstanceRequest,
): Promise<{ instance: ColabInstance; statusCode: 201 | 202 }> {
  let resolvedInput: CreateInstanceInput;
  let presetId: string | undefined;

  if ('presetId' in payload) {
    presetId = payload.presetId;
    const preset = await getPresetById(payload.presetId);
    if (!preset) {
      throw new ColabAdapterError(
        'SESSION_NOT_FOUND',
        `未找到预设模板 '${payload.presetId}'`,
      );
    }

    if (
      payload.acceleratorModel !== undefined &&
      payload.acceleratorModel !== null &&
      payload.acceleratorModel !== ''
    ) {
      if (preset.acceleratorType !== 'gpu') {
        throw new ColabAdapterError(
          'INVALID_INPUT',
          '仅 GPU 模板支持覆盖指定显卡型号',
        );
      }
      const upperOverride = payload.acceleratorModel.trim().toUpperCase();
      if (!GPU_MODELS.includes(upperOverride as (typeof GPU_MODELS)[number])) {
        throw new ColabAdapterError(
          'INVALID_INPUT',
          `GPU 型号必须是 ${GPU_MODELS.join(', ')} 之一`,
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
    throw new ColabAdapterError(
      'INVALID_INPUT',
      validatedResolved.error.issues[0]?.message ?? '实例硬件参数校验失败',
    );
  }
  resolvedInput = validatedResolved.data;

  const adapter = getColabAdapter();
  if (payload.async === true) {
    const { cliMode } = getServerEnv();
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
      return { instance: provisioning, statusCode: 202 };
    }

    const { binaryPath } = await resolveReadyColabBinary();
    const provisioning = startAsyncInstanceCreation({
      mode: 'real',
      input: resolvedInput,
      presetId,
      binaryPath,
    });
    return { instance: provisioning, statusCode: 202 };
  }

  const created = await adapter.createInstance(resolvedInput);
  return { instance: created, statusCode: 201 };
}
