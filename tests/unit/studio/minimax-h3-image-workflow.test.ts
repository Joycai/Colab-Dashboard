import { describe, expect, it } from 'vitest';
import {
  buildMiniMaxH3ImageComfyWorkflow,
  resolveMiniMaxH3ImageWeightSelection,
  snapImageDimensionTo32,
} from '@/lib/studio/models/minimax-h3-image';
import { getStudioCatalog } from '@/lib/studio/registry';
import {
  createStudioJobRequestSchema,
  miniMaxH3ImageGenerateParamsSchema,
} from '@/lib/schemas/studio';

describe('Studio registry & MiniMax-H3-Image workflow builder', () => {
  it('exposes image workspace as ready with minimax-h3-image default model', () => {
    const catalog = getStudioCatalog();
    const imageWs = catalog.workspaces.find((w) => w.modality === 'image');

    expect(imageWs?.status).toBe('ready');
    expect(imageWs?.defaultModelId).toBe('minimax-h3-image');
    expect(catalog.models.map((m) => m.id)).toContain('minimax-h3-image');
  });

  it('snaps non-zero image dimensions to multiples of 32 and preserves 0 auto-size', () => {
    expect(snapImageDimensionTo32(0)).toBe(0);
    expect(snapImageDimensionTo32(2040)).toBe(2048);
    expect(snapImageDimensionTo32(300)).toBe(512);
    expect(snapImageDimensionTo32(4096)).toBe(4096);
  });

  it('validates t2i vs edit requirements, 0x0 rules, 16-image cap, and modality pairing', () => {
    const t2iOk = miniMaxH3ImageGenerateParamsSchema.safeParse({
      modelId: 'minimax-h3-image',
      mode: 't2i',
      prompt: 'Chinese ink cyber temple in 4K',
    });
    expect(t2iOk.success).toBe(true);

    const editMissingRefs = miniMaxH3ImageGenerateParamsSchema.safeParse({
      modelId: 'minimax-h3-image',
      mode: 'edit',
      prompt: 'Keep <Picture 1> pose in rain',
      refAssetIds: [],
    });
    expect(editMissingRefs.success).toBe(false);

    const halfZero = miniMaxH3ImageGenerateParamsSchema.safeParse({
      modelId: 'minimax-h3-image',
      mode: 'edit',
      prompt: 'Keep <Picture 1>',
      width: 0,
      height: 2048,
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(halfZero.success).toBe(false);

    const bothZero = miniMaxH3ImageGenerateParamsSchema.safeParse({
      modelId: 'minimax-h3-image',
      mode: 'edit',
      prompt: 'Keep <Picture 1>',
      width: 0,
      height: 0,
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(bothZero.success).toBe(true);

    const nonMultiple = miniMaxH3ImageGenerateParamsSchema.safeParse({
      modelId: 'minimax-h3-image',
      mode: 't2i',
      prompt: 'test',
      width: 2050,
      height: 2048,
    });
    expect(nonMultiple.success).toBe(false);

    const seventeenRefs = Array.from(
      { length: 17 },
      (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`,
    );
    expect(
      miniMaxH3ImageGenerateParamsSchema.safeParse({
        modelId: 'minimax-h3-image',
        mode: 'edit',
        prompt: 'too many refs',
        refAssetIds: seventeenRefs,
      }).success,
    ).toBe(false);

    const mismatch = createStudioJobRequestSchema.safeParse({
      sessionName: 'img-a100',
      modality: 'video',
      params: {
        modelId: 'minimax-h3-image',
        mode: 't2i',
        prompt: 'mismatched modality',
      },
    });
    expect(mismatch.success).toBe(false);
  });

  it('builds verified T2I and multi-reference Edit ComfyUI graphs', () => {
    const weights = resolveMiniMaxH3ImageWeightSelection('A100', 'auto');
    expect(weights.dit).toBe('minimax_h3_image_pruned_int8_convrot.safetensors');
    expect(weights.vae).toBe('minimax_h3_image_vae_fp16.safetensors');

    const t2iParams = miniMaxH3ImageGenerateParamsSchema.parse({
      modelId: 'minimax-h3-image',
      mode: 't2i',
      prompt: 'Ultra detailed botanical poster at 4K',
      width: 4096,
      height: 4096,
      steps: 6,
      shift: 6,
      seed: 123,
    });

    const t2iGraph = buildMiniMaxH3ImageComfyWorkflow({
      params: t2iParams,
      weights,
      filenamePrefix: 'image/t2i_test',
      useScopedSagePatch: false,
    });

    expect(t2iGraph['2'].class_type).toBe('ModelSamplingAuraFlow');
    expect(t2iGraph['2'].inputs.shift).toBe(6);
    expect(t2iGraph['3']).toBeUndefined();
    expect(t2iGraph['4'].inputs.type).toBe('minimax');
    expect(t2iGraph['10'].class_type).toBe('MiniMaxH3ImageConditioning');
    expect(t2iGraph['10'].inputs.width).toBe(4096);
    expect(t2iGraph['11'].class_type).toBe('BasicGuider');
    expect(t2iGraph['11'].inputs.model).toEqual(['2', 0]);
    expect(t2iGraph['13'].inputs.sampler_name).toBe('euler');
    expect(t2iGraph['14'].inputs.scheduler).toBe('simple');
    expect(t2iGraph['14'].inputs.steps).toBe(6);
    expect(t2iGraph['17'].class_type).toBe('SaveImage');

    const editParams = miniMaxH3ImageGenerateParamsSchema.parse({
      modelId: 'minimax-h3-image',
      mode: 'edit',
      prompt: 'Put <Picture 1> in outfit from <Picture 2> and <Picture 3>',
      width: 0,
      height: 0,
      refAssetIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        '33333333-3333-4333-8333-333333333333',
      ],
    });

    const editGraph = buildMiniMaxH3ImageComfyWorkflow({
      params: editParams,
      weights,
      uploadedRefFilenames: ['p1.png', 'p2.png', 'p3.png'],
      filenamePrefix: 'image/edit_test',
      useScopedSagePatch: true,
    });

    expect(editGraph['3'].class_type).toBe(
      'MiniMaxH3MemoryEfficientSageAttentionPatch',
    );
    expect(editGraph['11'].inputs.model).toEqual(['3', 0]);
    expect(editGraph['80'].class_type).toBe('LoadImage');
    expect(editGraph['81'].inputs.image).toBe('p2.png');
    expect(editGraph['82'].inputs.image).toBe('p3.png');
    expect(editGraph['10'].inputs['images.image_1']).toEqual(['80', 0]);
    expect(editGraph['10'].inputs['images.image_2']).toEqual(['81', 0]);
    expect(editGraph['10'].inputs['images.image_3']).toEqual(['82', 0]);
  });
});
