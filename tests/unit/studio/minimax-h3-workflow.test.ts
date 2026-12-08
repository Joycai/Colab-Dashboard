import { describe, expect, it } from 'vitest';
import {
  buildMiniMaxH3ComfyWorkflow,
  getMiniMaxH3LoraResolutionHint,
  isFarFromPixelBudget,
  resolveMiniMaxH3WeightSelection,
  snapToMiniMaxFrameGrid,
  snapToMultipleOf32,
} from '@/lib/studio/models/minimax-h3';
import { getStudioCatalog } from '@/lib/studio/registry';
import { miniMaxH3GenerateParamsSchema } from '@/lib/schemas/studio';

describe('Studio registry & MiniMax-H3 workflow builder', () => {
  it('exposes both video and image workspaces as ready in Studio catalog', () => {
    const catalog = getStudioCatalog();
    const videoWs = catalog.workspaces.find((w) => w.modality === 'video');
    const imageWs = catalog.workspaces.find((w) => w.modality === 'image');

    expect(videoWs?.status).toBe('ready');
    expect(videoWs?.defaultModelId).toBe('minimax-h3');
    expect(imageWs?.status).toBe('ready');
    expect(imageWs?.defaultModelId).toBe('minimax-h3-image');
    expect(catalog.models.map((m) => m.id)).toContain('minimax-h3');
    expect(catalog.models.map((m) => m.id)).toContain('minimax-h3-image');
  });

  it('snaps dimensions to multiples of 32 and length to 17k+5 frame grid', () => {
    expect(snapToMultipleOf32(900)).toBe(896);
    expect(snapToMultipleOf32(500)).toBe(512);
    expect(snapToMiniMaxFrameGrid(120)).toBe(124);
    expect(snapToMiniMaxFrameGrid(175)).toBe(175);
  });

  it('validates mode-specific required input images or reference videos', () => {
    const refMissing = miniMaxH3GenerateParamsSchema.safeParse({
      modelId: 'minimax-h3',
      mode: 'ref2va',
      prompt: 'walk in ancient town',
      refAssetIds: [],
      refVideoAssetIds: [],
    });
    expect(refMissing.success).toBe(false);

    const refVideoOnlyOk = miniMaxH3GenerateParamsSchema.safeParse({
      modelId: 'minimax-h3',
      mode: 'ref2va',
      prompt: 'Reuse motion of <Video 1>',
      refAssetIds: [],
      refVideoAssetIds: ['33333333-3333-4333-8333-333333333333'],
    });
    expect(refVideoOnlyOk.success).toBe(true);

    const flMissing = miniMaxH3GenerateParamsSchema.safeParse({
      modelId: 'minimax-h3',
      mode: 'fl2va',
      prompt: 'walk in ancient town',
    });
    expect(flMissing.success).toBe(false);

    const t2vaOk = miniMaxH3GenerateParamsSchema.safeParse({
      modelId: 'minimax-h3',
      mode: 't2va',
      prompt: 'walk in ancient town',
    });
    expect(t2vaOk.success).toBe(true);
  });

  it('builds verified Ref2VA ComfyUI V3 graph with optional Scoped SageAttention patch', () => {
    const weights = resolveMiniMaxH3WeightSelection('A100', 'ref2va', 'turbo-4step');
    const params = miniMaxH3GenerateParamsSchema.parse({
      modelId: 'minimax-h3',
      mode: 'ref2va',
      prompt: '<Picture 1> walking with <Picture 2>',
      width: 896,
      height: 512,
      length: 124,
      turboMode: 'turbo-4step',
      attentionMode: 'scoped-sage',
      refAssetIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
      seed: 42,
    });

    const workflow = buildMiniMaxH3ComfyWorkflow({
      params,
      weights,
      uploadedRefFilenames: ['hero_front.png', 'hero_back.png'],
      filenamePrefix: 'video/minimax_test',
      useScopedSagePatch: true,
    });

    expect(workflow['4'].class_type).toBe('MiniMaxH3MemoryEfficientSageAttentionPatch');
    expect(workflow['5'].inputs.type).toBe('minimax');
    expect(workflow['10'].class_type).toBe('MiniMaxH3ReferenceToVideo');
    expect(workflow['10'].inputs['ref_images.ref_image_0']).toEqual(['80', 0]);
    expect(workflow['10'].inputs['ref_images.ref_image_1']).toEqual(['81', 0]);
    expect(workflow['11'].class_type).toBe('BasicGuider');
    expect(workflow['11'].inputs.model).toEqual(['4', 0]);
    expect(workflow['14'].inputs.steps).toBe(4);
    expect(workflow['16'].class_type).toBe('LTXVSeparateAVLatent');
    expect(workflow['20'].class_type).toBe('SaveVideo');
    expect(workflow['20'].inputs['format']).toBe('mp4');
    expect(workflow['20'].inputs['format.codec']).toBe('auto');
  });

  it('builds FL2VA and Base-30Step workflows using MiniMaxH3ImageToVideo and CFGGuider', () => {
    const weights = resolveMiniMaxH3WeightSelection('G4', 'fl2va', 'base-30step');
    expect(weights.lora).toBeNull();
    expect(weights.dit).toContain('minimax_h3_fl2va');

    const params = miniMaxH3GenerateParamsSchema.parse({
      modelId: 'minimax-h3',
      mode: 'fl2va',
      prompt: 'smooth transition',
      turboMode: 'base-30step',
      firstFrameAssetId: '11111111-1111-4111-8111-111111111111',
      cfg: 5.0,
    });

    const workflow = buildMiniMaxH3ComfyWorkflow({
      params,
      weights,
      uploadedFirstFrameFilename: 'start.png',
      filenamePrefix: 'video/fl2va_test',
      useScopedSagePatch: false,
    });

    expect(workflow['4']).toBeUndefined();
    expect(workflow['10'].class_type).toBe('MiniMaxH3ImageToVideo');
    expect(workflow['10'].inputs.audio_vae).toBeUndefined();
    expect(workflow['10'].inputs.first_frame).toEqual(['80', 0]);
    expect(workflow['10b'].class_type).toBe('ConditioningZeroOut');
    expect(workflow['11'].class_type).toBe('CFGGuider');
    expect(workflow['11'].inputs.cfg).toBe(5.0);
    expect(workflow['14'].inputs.steps).toBe(30);
  });

  it('wires LoadVideo -> GetVideoComponents -> MiniMaxH3ReferenceToVideo and chains h3_character_swap_v1.5 LoRA', () => {
    const weights = resolveMiniMaxH3WeightSelection('A100', 'ref2va', 'turbo-4step');
    const params = miniMaxH3GenerateParamsSchema.parse({
      modelId: 'minimax-h3',
      mode: 'ref2va',
      prompt:
        'Replace the character in <Video 1> with <Picture 1> in ancient street',
      refAssetIds: ['11111111-1111-4111-8111-111111111111'],
      refVideoAssetIds: ['33333333-3333-4333-8333-333333333333'],
      keepRefVideoAudio: true,
      enableCharacterSwapLora: true,
      characterSwapLoraStrength: 0.9,
      seed: 123,
    });

    const workflowWithAudio = buildMiniMaxH3ComfyWorkflow({
      params,
      weights,
      uploadedRefFilenames: ['hero.png'],
      uploadedRefVideoFilenames: ['motion_source.mp4'],
      characterSwapLoraName: 'h3_character_swap_v1.5.safetensors',
      filenamePrefix: 'video/swap_test',
      useScopedSagePatch: false,
    });

    expect(workflowWithAudio['2'].class_type).toBe('LoraLoaderModelOnly');
    expect(workflowWithAudio['2b'].class_type).toBe('LoraLoaderModelOnly');
    expect(workflowWithAudio['2b'].inputs).toEqual({
      model: ['2', 0],
      lora_name: 'h3_character_swap_v1.5.safetensors',
      strength_model: 0.9,
    });
    expect(workflowWithAudio['3'].inputs.model).toEqual(['2b', 0]);

    expect(workflowWithAudio['90']).toEqual({
      class_type: 'LoadVideo',
      inputs: { file: 'motion_source.mp4' },
    });
    expect(workflowWithAudio['95']).toEqual({
      class_type: 'GetVideoComponents',
      inputs: { video: ['90', 0] },
    });
    expect(workflowWithAudio['10'].inputs['ref_images.ref_image_0']).toEqual([
      '80',
      0,
    ]);
    expect(workflowWithAudio['10'].inputs['ref_videos.ref_video_0']).toEqual([
      '95',
      0,
    ]);
    expect(
      workflowWithAudio['10'].inputs['ref_video_audios.ref_video_audio_0'],
    ).toEqual(['95', 1]);

    const workflowNoAudio = buildMiniMaxH3ComfyWorkflow({
      params: { ...params, keepRefVideoAudio: false },
      weights,
      uploadedRefFilenames: ['hero.png'],
      uploadedRefVideoFilenames: ['motion_source.mp4'],
      characterSwapLoraName: 'h3_character_swap_v1.5.safetensors',
      filenamePrefix: 'video/swap_test_muted',
      useScopedSagePatch: false,
    });
    expect(
      workflowNoAudio['10'].inputs['ref_video_audios.ref_video_audio_0'],
    ).toBeUndefined();
  });

  it('returns LoRA resolution hints per mode/turbo', () => {
    expect(getMiniMaxH3LoraResolutionHint('ref2va', 'base-30step')).toBeNull();
    expect(getMiniMaxH3LoraResolutionHint('fl2va', 'base-30step')).toBeNull();
    expect(getMiniMaxH3LoraResolutionHint('t2va', 'base-30step')).toBeNull();

    const fl2va4Step = getMiniMaxH3LoraResolutionHint('fl2va', 'turbo-4step');
    expect(fl2va4Step).not.toBeNull();
    expect(fl2va4Step?.trainedResolution).toBe('768p');
    expect(fl2va4Step?.pixelBudget).toBe(1344 * 768);
    expect(fl2va4Step?.presets).toHaveLength(3);
    for (const preset of fl2va4Step?.presets ?? []) {
      expect(preset.width % 32).toBe(0);
      expect(preset.height % 32).toBe(0);
      expect(preset.width).toBeGreaterThanOrEqual(256);
      expect(preset.width).toBeLessThanOrEqual(1920);
      expect(preset.height).toBeGreaterThanOrEqual(256);
      expect(preset.height).toBeLessThanOrEqual(1920);
    }

    const t2va4Step = getMiniMaxH3LoraResolutionHint('t2va', 'turbo-4step');
    expect(t2va4Step).toEqual(fl2va4Step);

    const ref2va4Step = getMiniMaxH3LoraResolutionHint('ref2va', 'turbo-4step');
    expect(ref2va4Step?.trainedResolution).toBeNull();
    expect(ref2va4Step?.pixelBudget).toBeNull();
    expect(ref2va4Step?.presets).toEqual([]);

    const fl2va8Step = getMiniMaxH3LoraResolutionHint('fl2va', 'turbo-8step');
    expect(fl2va8Step?.trainedResolution).toBeNull();
    expect(fl2va8Step?.pixelBudget).toBeNull();
    expect(fl2va8Step?.presets).toEqual([]);

    expect(isFarFromPixelBudget(896, 512, 1344 * 768)).toBe(true);
    expect(isFarFromPixelBudget(1344, 768, 1344 * 768)).toBe(false);
    expect(isFarFromPixelBudget(1024, 1024, 1344 * 768)).toBe(false);
  });
});
