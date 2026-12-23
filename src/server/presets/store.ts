import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  type CreatePresetInput,
  type InstancePreset,
  type UpdatePresetInput,
  isSingleShapeModel,
  presetsFileSchema,
} from '@/lib/schemas/preset';
import { ColabAdapterError } from '@/server/colab/errors';
import { getServerEnv } from '@/server/config/env';
import {
  createBuiltinDeploymentPresets,
  createStarterPresets,
} from './defaults';

function getPresetsFilePath(dataDir?: string): string {
  const resolvedDir = dataDir ?? getServerEnv().dataDir;
  return path.join(resolvedDir, 'presets.json');
}

// Serialize concurrent reads/seeds and writes to presets.json within this process.
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueuePresetsTask<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

function sortPresets(presets: InstancePreset[]): InstancePreset[] {
  return [...presets].sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}

async function writePresetsFile(
  presets: InstancePreset[],
  dataDir?: string,
  dismissedBuiltins?: string[],
): Promise<InstancePreset[]> {
  const filePath = getPresetsFilePath(dataDir);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const normalizedDismissed =
    dismissedBuiltins && dismissedBuiltins.length > 0
      ? Array.from(new Set(dismissedBuiltins))
      : undefined;

  const validated = presetsFileSchema.parse({
    schemaVersion: 1,
    presets,
    ...(normalizedDismissed ? { dismissedBuiltins: normalizedDismissed } : {}),
  });

  const tmpPath = path.join(
    dir,
    `.presets.${process.pid}.${randomUUID()}.tmp`,
  );
  const payload = `${JSON.stringify(validated, null, 2)}\n`;

  try {
    await fs.writeFile(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }

  return sortPresets(validated.presets);
}

interface PresetsState {
  presets: InstancePreset[];
  dismissedBuiltins: string[];
}

async function readOrSeedPresetsStateUnsafe(
  dataDir?: string,
): Promise<PresetsState> {
  const filePath = getPresetsFilePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = presetsFileSchema.safeParse(parsed);
    if (!validated.success) {
      throw new ColabAdapterError(
        'INTERNAL_ERROR',
        '本地 presets.json 格式校验失败，请检查数据文件内容',
      );
    }

    const dismissed = validated.data.dismissedBuiltins ?? [];
    const dismissedSet = new Set(dismissed);
    let migrated = false;
    const migratedPresets = validated.data.presets.map((item) => {
      if (
        item.deployment?.templateId === 'hf-gguf-llm' &&
        item.deployment.remotePort === 8080
      ) {
        migrated = true;
        return {
          ...item,
          deployment: {
            ...item.deployment,
            remotePort: 18080,
          },
        };
      }
      return item;
    });
    const existingIds = new Set(migratedPresets.map((item) => item.id));
    const missingBuiltins = createBuiltinDeploymentPresets().filter(
      (builtin) => !existingIds.has(builtin.id) && !dismissedSet.has(builtin.id),
    );

    if (migrated || missingBuiltins.length > 0) {
      const merged = [...migratedPresets, ...missingBuiltins];
      const sorted = await writePresetsFile(merged, dataDir, dismissed);
      return { presets: sorted, dismissedBuiltins: dismissed };
    }

    return {
      presets: sortPresets(migratedPresets),
      dismissedBuiltins: dismissed,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      const seeded = createStarterPresets();
      const sorted = await writePresetsFile(seeded, dataDir);
      return { presets: sorted, dismissedBuiltins: [] };
    }
    throw err;
  }
}

export async function listPresets(dataDir?: string): Promise<InstancePreset[]> {
  return enqueuePresetsTask(async () => {
    const state = await readOrSeedPresetsStateUnsafe(dataDir);
    return state.presets;
  });
}

export async function getPresetById(
  id: string,
  dataDir?: string,
): Promise<InstancePreset | null> {
  const presets = await listPresets(dataDir);
  return presets.find((item) => item.id === id) ?? null;
}

export async function createPreset(
  input: CreatePresetInput,
  dataDir?: string,
): Promise<InstancePreset> {
  return enqueuePresetsTask(async () => {
    const state = await readOrSeedPresetsStateUnsafe(dataDir);
    const now = new Date().toISOString();

    const nextPreset: InstancePreset = {
      id: `preset-${randomUUID().slice(0, 8)}`,
      name: input.name,
      description: input.description ?? '',
      sessionNamePrefix: input.sessionNamePrefix,
      acceleratorType: input.acceleratorType,
      acceleratorModel: input.acceleratorModel,
      highMem: input.highMem,
      pinned: Boolean(input.pinned),
      isDefault: false,
      ...(input.deployment ? { deployment: input.deployment } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await writePresetsFile(
      [...state.presets, nextPreset],
      dataDir,
      state.dismissedBuiltins,
    );
    return nextPreset;
  });
}

export async function updatePreset(
  id: string,
  patch: UpdatePresetInput,
  dataDir?: string,
): Promise<InstancePreset | null> {
  return enqueuePresetsTask(async () => {
    const state = await readOrSeedPresetsStateUnsafe(dataDir);
    const index = state.presets.findIndex((item) => item.id === id);
    if (index === -1) {
      return null;
    }

    const existing = state.presets[index];
    const nextType = patch.acceleratorType ?? existing.acceleratorType;

    let nextModel: string | null =
      patch.acceleratorModel !== undefined
        ? patch.acceleratorModel
          ? patch.acceleratorModel.trim().toUpperCase()
          : null
        : existing.acceleratorModel;

    if (nextType === 'cpu') {
      nextModel = null;
    } else if (!nextModel) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `切换为 ${nextType.toUpperCase()} 时必须指定加速器型号`,
      );
    }

    const nextDeployment =
      patch.deployment === null
        ? undefined
        : patch.deployment !== undefined
          ? patch.deployment
          : existing.deployment;

    if (nextDeployment && nextType !== 'gpu') {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        '部署模板仅支持 GPU 加速器',
      );
    }

    const rawHighMem =
      patch.highMem !== undefined ? patch.highMem : existing.highMem;
    const nextHighMem =
      nextType === 'tpu' || isSingleShapeModel(nextModel) ? false : rawHighMem;

    const { deployment: _prevDeployment, ...existingRest } = existing;
    void _prevDeployment;

    const updated: InstancePreset = {
      ...existingRest,
      name: patch.name ?? existing.name,
      description:
        patch.description !== undefined
          ? patch.description
          : existing.description,
      sessionNamePrefix:
        patch.sessionNamePrefix === null
          ? undefined
          : patch.sessionNamePrefix !== undefined
            ? patch.sessionNamePrefix
            : existing.sessionNamePrefix,
      acceleratorType: nextType,
      acceleratorModel: nextModel,
      highMem: nextHighMem,
      pinned: patch.pinned !== undefined ? patch.pinned : existing.pinned,
      ...(nextDeployment ? { deployment: nextDeployment } : {}),
      updatedAt: new Date().toISOString(),
    };

    const nextList = [...state.presets];
    nextList[index] = updated;
    await writePresetsFile(nextList, dataDir, state.dismissedBuiltins);
    return updated;
  });
}

export async function deletePreset(
  id: string,
  dataDir?: string,
): Promise<boolean> {
  return enqueuePresetsTask(async () => {
    const state = await readOrSeedPresetsStateUnsafe(dataDir);
    const filtered = state.presets.filter((item) => item.id !== id);
    if (filtered.length === state.presets.length) {
      return false;
    }

    const builtinIds = new Set(
      createBuiltinDeploymentPresets().map((item) => item.id),
    );
    const nextDismissed = builtinIds.has(id)
      ? [...state.dismissedBuiltins, id]
      : state.dismissedBuiltins;

    await writePresetsFile(filtered, dataDir, nextDismissed);
    return true;
  });
}
