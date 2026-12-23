import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPresetInputSchema } from '@/lib/schemas/preset';
import {
  createPreset,
  deletePreset,
  getPresetById,
  listPresets,
  updatePreset,
} from '@/server/presets/store';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-presets-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('presets store', () => {
  it('auto-seeds 11 starter presets (including MiniMax-H3, MiniMax-H3-Image, Qwen-Edit-2511, HF GGUF LLM, Gemma 4 31B writing, Gemma 4 26B-A4B MoE, and Gemma 4 26B-A4B Heretic) with schemaVersion 1 and leaves no temp files', async () => {
    const dir = await makeTempDir();
    const presets = await listPresets(dir);

    expect(presets).toHaveLength(11);
    expect(presets.map((p) => p.id)).toEqual([
      'preset-cpu-standard',
      'preset-t4-standard',
      'preset-l4-inference',
      'preset-a100-highmem',
      'preset-minimax-h3-deploy',
      'preset-minimax-h3-image-deploy',
      'preset-qwen-image-edit-2511-deploy',
      'preset-hf-gguf-llm-deploy',
      'preset-gemma4-31b-writing-deploy',
      'preset-gemma4-26b-a4b-moe-deploy',
      'preset-gemma4-26b-a4b-heretic-deploy',
    ]);

    const minimax = presets.find((p) => p.id === 'preset-minimax-h3-deploy');
    expect(minimax?.deployment?.templateId).toBe('minimax-h3');
    expect(minimax?.acceleratorModel).toBe('G4');

    const minimaxImage = presets.find(
      (p) => p.id === 'preset-minimax-h3-image-deploy',
    );
    expect(minimaxImage?.deployment?.templateId).toBe('minimax-h3-image');
    expect(minimaxImage?.acceleratorModel).toBe('A100');

    const qwenEdit = presets.find(
      (p) => p.id === 'preset-qwen-image-edit-2511-deploy',
    );
    expect(qwenEdit?.deployment?.templateId).toBe('qwen-image-edit-2511');
    expect(qwenEdit?.acceleratorModel).toBe('L4');

    const llm = presets.find((p) => p.id === 'preset-hf-gguf-llm-deploy');
    expect(llm?.deployment?.templateId).toBe('hf-gguf-llm');
    expect(llm?.acceleratorModel).toBe('A100');
    if (llm?.deployment?.templateId === 'hf-gguf-llm') {
      expect(llm.deployment.hfRepoId).toBe(
        'AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF',
      );
      expect(llm.deployment.remotePort).toBe(18080);
      expect(llm.deployment.localPort).toBe(8080);
    }

    const gemma4 = presets.find(
      (p) => p.id === 'preset-gemma4-31b-writing-deploy',
    );
    expect(gemma4?.deployment?.templateId).toBe('hf-gguf-llm');
    expect(gemma4?.acceleratorModel).toBe('A100');
    if (gemma4?.deployment?.templateId === 'hf-gguf-llm') {
      expect(gemma4.deployment.hfRepoId).toBe(
        'mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF',
      );
      expect(gemma4.deployment.modelAlias).toBe('gemma-4-31b-abliterated');
      expect(gemma4.deployment.ctxSize).toBe(32768);
      expect(gemma4.deployment.moeOffloadMode).toBe('none');
    }

    const gemma4Moe = presets.find(
      (p) => p.id === 'preset-gemma4-26b-a4b-moe-deploy',
    );
    expect(gemma4Moe?.deployment?.templateId).toBe('hf-gguf-llm');
    expect(gemma4Moe?.acceleratorModel).toBe('L4');
    expect(gemma4Moe?.highMem).toBe(false);
    if (gemma4Moe?.deployment?.templateId === 'hf-gguf-llm') {
      expect(gemma4Moe.deployment.hfRepoId).toBe(
        'mradermacher/gemma-4-26B-A4B-it-abliterated-GGUF',
      );
      expect(gemma4Moe.deployment.modelAlias).toBe(
        'gemma-4-26b-a4b-abliterated',
      );
      expect(gemma4Moe.deployment.ctxSize).toBe(32768);
      expect(gemma4Moe.deployment.moeOffloadMode).toBe('auto');
    }

    const gemma4Heretic = presets.find(
      (p) => p.id === 'preset-gemma4-26b-a4b-heretic-deploy',
    );
    expect(gemma4Heretic?.deployment?.templateId).toBe('hf-gguf-llm');
    expect(gemma4Heretic?.acceleratorModel).toBe('L4');
    expect(gemma4Heretic?.highMem).toBe(false);
    if (gemma4Heretic?.deployment?.templateId === 'hf-gguf-llm') {
      expect(gemma4Heretic.deployment.hfRepoId).toBe(
        'mradermacher/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF',
      );
      expect(gemma4Heretic.deployment.modelAlias).toBe(
        'gemma-4-26b-a4b-heretic',
      );
      expect(gemma4Heretic.deployment.ctxSize).toBe(32768);
      expect(gemma4Heretic.deployment.moeOffloadMode).toBe('auto');
    }

    const files = await fs.readdir(dir);
    expect(files).toEqual(['presets.json']);

    const raw = JSON.parse(
      await fs.readFile(path.join(dir, 'presets.json'), 'utf8'),
    );
    expect(raw.schemaVersion).toBe(1);
    expect(raw.presets).toHaveLength(11);
  });

  it('migrates legacy 4-preset files to include MiniMax-H3, MiniMax-H3-Image, and HF GGUF LLM and respects dismissedBuiltins after delete', async () => {
    const dir = await makeTempDir();
    const now = '2026-12-07T00:00:00.000Z';
    await fs.writeFile(
      path.join(dir, 'presets.json'),
      JSON.stringify({
        schemaVersion: 1,
        presets: [
          {
            id: 'preset-custom-keep',
            name: '自定义保留模板',
            description: 'legacy custom',
            acceleratorType: 'gpu',
            acceleratorModel: 'T4',
            highMem: false,
            pinned: false,
            isDefault: false,
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
      'utf8',
    );

    const migrated = await listPresets(dir);
    expect(migrated.some((p) => p.id === 'preset-custom-keep')).toBe(true);
    expect(migrated.some((p) => p.id === 'preset-minimax-h3-deploy')).toBe(
      true,
    );
    expect(
      migrated.some((p) => p.id === 'preset-minimax-h3-image-deploy'),
    ).toBe(true);
    expect(
      migrated.some((p) => p.id === 'preset-qwen-image-edit-2511-deploy'),
    ).toBe(true);
    expect(migrated.some((p) => p.id === 'preset-hf-gguf-llm-deploy')).toBe(
      true,
    );
    expect(
      migrated.some((p) => p.id === 'preset-gemma4-31b-writing-deploy'),
    ).toBe(true);
    expect(
      migrated.some((p) => p.id === 'preset-gemma4-26b-a4b-moe-deploy'),
    ).toBe(true);
    expect(
      migrated.some((p) => p.id === 'preset-gemma4-26b-a4b-heretic-deploy'),
    ).toBe(true);

    const deleted = await deletePreset('preset-minimax-h3-deploy', dir);
    expect(deleted).toBe(true);
    const deletedImage = await deletePreset(
      'preset-minimax-h3-image-deploy',
      dir,
    );
    expect(deletedImage).toBe(true);
    const deletedQwen = await deletePreset(
      'preset-qwen-image-edit-2511-deploy',
      dir,
    );
    expect(deletedQwen).toBe(true);
    const deletedLlm = await deletePreset('preset-hf-gguf-llm-deploy', dir);
    expect(deletedLlm).toBe(true);
    const deletedGemma4 = await deletePreset(
      'preset-gemma4-31b-writing-deploy',
      dir,
    );
    expect(deletedGemma4).toBe(true);
    const deletedGemma4Moe = await deletePreset(
      'preset-gemma4-26b-a4b-moe-deploy',
      dir,
    );
    expect(deletedGemma4Moe).toBe(true);
    const deletedGemma4Heretic = await deletePreset(
      'preset-gemma4-26b-a4b-heretic-deploy',
      dir,
    );
    expect(deletedGemma4Heretic).toBe(true);

    const afterDelete = await listPresets(dir);
    expect(afterDelete.some((p) => p.id === 'preset-minimax-h3-deploy')).toBe(
      false,
    );
    expect(
      afterDelete.some((p) => p.id === 'preset-minimax-h3-image-deploy'),
    ).toBe(false);
    expect(
      afterDelete.some((p) => p.id === 'preset-qwen-image-edit-2511-deploy'),
    ).toBe(false);
    expect(afterDelete.some((p) => p.id === 'preset-hf-gguf-llm-deploy')).toBe(
      false,
    );
    expect(
      afterDelete.some((p) => p.id === 'preset-gemma4-31b-writing-deploy'),
    ).toBe(false);
    expect(
      afterDelete.some((p) => p.id === 'preset-gemma4-26b-a4b-moe-deploy'),
    ).toBe(false);
    expect(
      afterDelete.some((p) => p.id === 'preset-gemma4-26b-a4b-heretic-deploy'),
    ).toBe(false);
    expect(afterDelete.some((p) => p.id === 'preset-custom-keep')).toBe(true);
  });

  it('creates, updates, and deletes presets atomically and normalizes single-shape highMem', async () => {
    const dir = await makeTempDir();
    await listPresets(dir);

    const validatedCreate = createPresetInputSchema.parse({
      name: 'L4 测试模板',
      description: '单形状验证',
      sessionNamePrefix: 'test-l4',
      acceleratorType: 'gpu',
      acceleratorModel: 'l4',
      highMem: true,
      pinned: false,
    });

    // L4 is single-shape, so highMem is normalized to false
    expect(validatedCreate.acceleratorModel).toBe('L4');
    expect(validatedCreate.highMem).toBe(false);

    const created = await createPreset(validatedCreate, dir);
    expect(created.id).toMatch(/^preset-/);
    expect((await getPresetById(created.id, dir))?.name).toBe('L4 测试模板');

    const updated = await updatePreset(
      created.id,
      {
        name: 'A100 升级模板',
        acceleratorType: 'gpu',
        acceleratorModel: 'A100',
        highMem: true,
        pinned: true,
      },
      dir,
    );
    expect(updated?.acceleratorModel).toBe('A100');
    expect(updated?.highMem).toBe(true);
    expect(updated?.pinned).toBe(true);

    const deleted = await deletePreset(created.id, dir);
    expect(deleted).toBe(true);
    expect(await getPresetById(created.id, dir)).toBeNull();

    const files = await fs.readdir(dir);
    expect(files).toEqual(['presets.json']);
  });

  it('rejects invalid hardware combinations and unsafe session prefixes', () => {
    expect(
      createPresetInputSchema.safeParse({
        name: 'Bad CPU',
        acceleratorType: 'cpu',
        acceleratorModel: 'A100',
      }).success,
    ).toBe(false);

    expect(
      createPresetInputSchema.safeParse({
        name: 'Bad Prefix',
        sessionNamePrefix: '../bad;rm',
        acceleratorType: 'cpu',
      }).success,
    ).toBe(false);
  });

  it('serializes concurrent createPreset calls without losing updates', async () => {
    const dir = await makeTempDir();
    const inputs = ['并发模板 A', '并发模板 B', '并发模板 C', '并发模板 D'].map(
      (name) =>
        createPresetInputSchema.parse({
          name,
          acceleratorType: 'gpu',
          acceleratorModel: 'L4',
        }),
    );

    const created = await Promise.all(
      inputs.map((input) => createPreset(input, dir)),
    );
    expect(created).toHaveLength(4);

    const all = await listPresets(dir);
    for (const item of created) {
      expect(all.some((p) => p.id === item.id && p.name === item.name)).toBe(
        true,
      );
    }

    const files = await fs.readdir(dir);
    expect(files).toEqual(['presets.json']);
  });

  it('migrates legacy hf-gguf-llm presets using remotePort 8080 to 18080 while keeping localPort 8080', async () => {
    const dir = await makeTempDir();
    const now = '2026-12-23T00:00:00.000Z';
    await fs.writeFile(
      path.join(dir, 'presets.json'),
      JSON.stringify({
        schemaVersion: 1,
        presets: [
          {
            id: 'preset-legacy-llm',
            name: 'Legacy LLM 8080',
            description: 'legacy remotePort conflict',
            acceleratorType: 'gpu',
            acceleratorModel: 'L4',
            highMem: false,
            pinned: false,
            isDefault: false,
            deployment: {
              templateId: 'hf-gguf-llm',
              hfRepoId: 'mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF',
              quantPreference: 'auto',
              modelAlias: 'gemma-4-31b-abliterated',
              ctxSize: 32768,
              kvCacheType: 'q8_0',
              enableFlashAttention: true,
              enableJinja: true,
              moeOffloadMode: 'none',
              driveModelDir: '/content/drive/MyDrive/colab-models/llm',
              driveCacheMode: 'nvme-sync',
              enableHfTransfer: true,
              remotePort: 8080,
              localPort: 8080,
              requireApiKey: false,
              exposureMode: 'ssh-tunnel',
            },
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
      'utf8',
    );

    const presets = await listPresets(dir);
    const migrated = presets.find((p) => p.id === 'preset-legacy-llm');
    expect(migrated?.deployment?.templateId).toBe('hf-gguf-llm');
    if (migrated?.deployment?.templateId === 'hf-gguf-llm') {
      expect(migrated.deployment.remotePort).toBe(18080);
      expect(migrated.deployment.localPort).toBe(8080);
    }

    const persisted = JSON.parse(
      await fs.readFile(path.join(dir, 'presets.json'), 'utf8'),
    ) as { presets: Array<{ id: string; deployment?: { remotePort?: number; localPort?: number } }> };
    const persistedLegacy = persisted.presets.find(
      (p) => p.id === 'preset-legacy-llm',
    );
    expect(persistedLegacy?.deployment?.remotePort).toBe(18080);
    expect(persistedLegacy?.deployment?.localPort).toBe(8080);
  });
});
