import { describe, expect, it } from 'vitest';
import {
  buildMiniMaxH3ImageComfyWorkflow,
  resolveMiniMaxH3ImageWeightSelection,
} from '@/lib/studio/models/minimax-h3-image';
import {
  buildQwenImageEdit2511ComfyWorkflow,
  getRecommendedQwenLorasForTask,
  resolveQwenEdit2511WeightSelection,
} from '@/lib/studio/models/qwen-image-edit-2511';
import { getStudioCatalog } from '@/lib/studio/registry';
import {
  createStudioJobRequestSchema,
  qwenImageEdit2511GenerateParamsSchema,
  studioLoraSelectionSchema,
} from '@/lib/schemas/studio';

describe('Character / Outfit / Consistency Studio workflows', () => {
  it('registers character workspace and qwen-image-edit-2511 in Studio catalog', () => {
    const catalog = getStudioCatalog();
    expect(catalog.workspaces).toHaveLength(3);
    const charWs = catalog.workspaces.find((w) => w.modality === 'character');
    expect(charWs?.status).toBe('ready');
    expect(charWs?.defaultModelId).toBe('qwen-image-edit-2511');
    expect(catalog.models.map((m) => m.id)).toContain('qwen-image-edit-2511');
  });

  it('validates task image requirements, 0x0 auto size, LoRA path traversal, and modality pairing', () => {
    const swapMissingSecond = qwenImageEdit2511GenerateParamsSchema.safeParse({
      modelId: 'qwen-image-edit-2511',
      mode: 'outfit-swap',
      prompt: 'Dress person in image1 in outfit from image2',
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(swapMissingSecond.success).toBe(false);

    const extractOneImgOk = qwenImageEdit2511GenerateParamsSchema.safeParse({
      modelId: 'qwen-image-edit-2511',
      mode: 'extract-outfit',
      prompt: 'Extract clothing to flat lay',
      width: 0,
      height: 0,
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(extractOneImgOk.success).toBe(true);

    expect(
      studioLoraSelectionSchema.safeParse({
        name: '../evil.safetensors',
      }).success,
    ).toBe(false);

    expect(
      studioLoraSelectionSchema.safeParse({
        name: 'custom_lora.pt',
      }).success,
    ).toBe(false);

    const mismatch = createStudioJobRequestSchema.safeParse({
      sessionName: 'qwen-l4-01',
      modality: 'video',
      params: {
        modelId: 'qwen-image-edit-2511',
        mode: 'consistency',
        prompt: 'front view',
        refAssetIds: ['11111111-1111-4111-8111-111111111111'],
      },
    });
    expect(mismatch.success).toBe(false);
  });

  it('builds Qwen-Image-Edit-2511 graph with chained LoRAs, CFGNorm, FluxKontextMultiReferenceLatentMethod, and VAEEncode auto-sizing', () => {
    const weights = resolveQwenEdit2511WeightSelection('L4', 'auto');
    expect(weights.dit).toBe('qwen_image_edit_2511_fp8mixed.safetensors');

    const params = qwenImageEdit2511GenerateParamsSchema.parse({
      modelId: 'qwen-image-edit-2511',
      mode: 'character-swap',
      prompt: 'Replace person in image1 with character from image2',
      width: 0,
      height: 0,
      steps: 4,
      cfg: 1.0,
      shift: 3.1,
      seed: 77,
      refAssetIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
      loras: getRecommendedQwenLorasForTask('character-swap', true),
    });

    const graph = buildQwenImageEdit2511ComfyWorkflow({
      params,
      weights,
      uploadedRefFilenames: ['base.png', 'target_face.png'],
      filenamePrefix: 'image/character_test',
      useMultiRefMethod: true,
    });

    expect(graph['20'].class_type).toBe('LoraLoaderModelOnly');
    expect(graph['21'].class_type).toBe('LoraLoaderModelOnly');
    expect(graph['21'].inputs.model).toEqual(['20', 0]);
    expect(graph['2'].class_type).toBe('ModelSamplingAuraFlow');
    expect(graph['2'].inputs.model).toEqual(['21', 0]);
    expect(graph['3'].class_type).toBe('CFGNorm');
    expect(graph['4'].inputs.type).toBe('qwen_image');
    expect(graph['10'].class_type).toBe('TextEncodeQwenImageEditPlus');
    expect(graph['10'].inputs.image1).toEqual(['80', 0]);
    expect(graph['10'].inputs.image2).toEqual(['81', 0]);
    expect(graph['10p'].class_type).toBe(
      'FluxKontextMultiReferenceLatentMethod',
    );
    expect(graph['10n'].class_type).toBe('ConditioningZeroOut');
    expect(graph['11'].class_type).toBe('VAEEncode');
    expect(graph['12'].class_type).toBe('KSampler');
    expect(graph['12'].inputs.positive).toEqual(['10p', 0]);
    expect(graph['14'].class_type).toBe('SaveImage');
  });

  it('builds Qwen graph with EmptySD3LatentImage when explicit size and CFG > 1, plus MiniMax-H3-Image chained LoRAs', () => {
    const qwenWeights = resolveQwenEdit2511WeightSelection('A100');
    const explicitParams = qwenImageEdit2511GenerateParamsSchema.parse({
      modelId: 'qwen-image-edit-2511',
      mode: 'consistency',
      prompt: 'Side view 90 deg',
      width: 1024,
      height: 1024,
      steps: 20,
      cfg: 4.0,
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
      loras: [],
    });

    const explicitGraph = buildQwenImageEdit2511ComfyWorkflow({
      params: explicitParams,
      weights: qwenWeights,
      uploadedRefFilenames: ['char.png'],
      filenamePrefix: 'image/cons_test',
      useMultiRefMethod: false,
    });
    expect(explicitGraph['11'].class_type).toBe('EmptySD3LatentImage');
    expect(explicitGraph['10n_raw'].class_type).toBe(
      'TextEncodeQwenImageEditPlus',
    );
    expect(explicitGraph['12'].inputs.negative).toEqual(['10n_raw', 0]);

    const mmWeights = resolveMiniMaxH3ImageWeightSelection('A100', 'auto');
    const mmGraph = buildMiniMaxH3ImageComfyWorkflow({
      params: {
        modelId: 'minimax-h3-image',
        mode: 'edit',
        characterTask: 'outfit-swap',
        prompt: 'Keep <Picture 1> wear <Picture 2>',
        width: 2048,
        height: 2048,
        steps: 6,
        shift: 6,
        attentionMode: 'sdpa-flash',
        refAssetIds: [
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
        ],
        loras: [
          {
            name: 'custom_img_style.safetensors',
            strength: 0.8,
            enabled: true,
          },
        ],
      },
      weights: mmWeights,
      uploadedRefFilenames: ['p1.png', 'p2.png'],
      filenamePrefix: 'image/mm_char_test',
      useScopedSagePatch: false,
    });
    expect(mmGraph['20'].class_type).toBe('LoraLoaderModelOnly');
    expect(mmGraph['2'].inputs.model).toEqual(['20', 0]);
  });
});
