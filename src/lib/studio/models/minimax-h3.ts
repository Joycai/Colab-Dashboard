import { resolveMiniMaxH3Files } from '@/lib/deployments/minimax-h3';
import { resolveWorkflowSeed } from '@/lib/studio/models/workflow-builder';
import type { MiniMaxH3TurboMode, MiniMaxH3Workflow } from '@/lib/schemas/deployment';
import type {
  MiniMaxH3GenerateParams,
  MiniMaxH3StudioMode,
} from '@/lib/schemas/studio';

export interface MiniMaxH3AspectPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  note: string;
}

export const MINIMAX_H3_ASPECT_PRESETS: readonly MiniMaxH3AspectPreset[] = [
  {
    id: '16:9-fast',
    label: '16:9 横屏速出 (896×512)',
    width: 896,
    height: 512,
    note: 'A100 4-Step 实测 ~105s，适合验证动作与运镜',
  },
  {
    id: '16:9-hd',
    label: '16:9 横屏高清 (1280×704)',
    width: 1280,
    height: 704,
    note: '高画质推荐（建议 G4 / H100 / A100）',
  },
  {
    id: '9:16-fast',
    label: '9:16 竖屏 (512×896)',
    width: 512,
    height: 896,
    note: '适合短视频竖屏与全身构图',
  },
  {
    id: '1:1-square',
    label: '1:1 方形 (640×640)',
    width: 640,
    height: 640,
    note: '均衡构图',
  },
] as const;

export interface MiniMaxH3LoraResolutionHint {
  loraLabel: string;
  trainedResolution: string | null;
  pixelBudget: number | null;
  presets: readonly MiniMaxH3AspectPreset[];
  note: string;
}

export const MINIMAX_H3_768P_PRESETS: readonly MiniMaxH3AspectPreset[] = [
  {
    id: '768p-16:9',
    label: '16:9 768p (1344×768)',
    width: 1344,
    height: 768,
    note: 'FL2VA 4-Step LoRA 训练分辨率',
  },
  {
    id: '768p-9:16',
    label: '9:16 768p (768×1344)',
    width: 768,
    height: 1344,
    note: '竖屏 768p 等像素预算',
  },
  {
    id: '768p-1:1',
    label: '1:1 768p 等像素 (1024×1024)',
    width: 1024,
    height: 1024,
    note: '方形，与 1344×768 像素预算一致',
  },
] as const;

/**
 * Returns Turbo LoRA resolution guidance for the active video mode and turbo tier,
 * or null when running base 30-step without a Turbo LoRA.
 */
export function getMiniMaxH3LoraResolutionHint(
  mode: MiniMaxH3StudioMode,
  turboMode: MiniMaxH3TurboMode,
): MiniMaxH3LoraResolutionHint | null {
  if (turboMode === 'base-30step') {
    return null;
  }

  if (mode === 'ref2va') {
    return {
      loraLabel: 'Ref2VA 4-Step Turbo LoRA v0.1',
      trainedResolution: null,
      pixelBudget: null,
      presets: [],
      note: '官方未标注训练分辨率，建议沿用通用预设（896×512 / 1280×704）',
    };
  }

  if (turboMode === 'turbo-4step') {
    return {
      loraLabel: 'FL2VA 4-Step Turbo LoRA (768p)',
      trainedResolution: '768p',
      pixelBudget: 1344 * 768,
      presets: MINIMAX_H3_768P_PRESETS,
      note: '按 768p 像素预算蒸馏，偏离过大可能出现画质下降或形变',
    };
  }

  return {
    loraLabel: 'FL2VA 8-Step Turbo LoRA v1.0',
    trainedResolution: null,
    pixelBudget: null,
    presets: [],
    note: '官方未标注训练分辨率，建议沿用通用预设（896×512 / 1280×704）',
  };
}

/**
 * Checks whether the pixel count of (width × height) deviates from the LoRA
 * training pixel budget beyond the given relative tolerance.
 */
export function isFarFromPixelBudget(
  width: number,
  height: number,
  budget: number,
  tolerance = 0.25,
): boolean {
  if (budget <= 0) return false;
  return Math.abs(width * height - budget) / budget > tolerance;
}

export interface MiniMaxH3DurationPreset {
  length: number;
  label: string;
  approxSeconds: number;
}

export const MINIMAX_H3_DURATION_PRESETS: readonly MiniMaxH3DurationPreset[] = [
  { length: 124, label: '约 5.2 秒 (124 帧)', approxSeconds: 5.17 },
  { length: 175, label: '约 7.3 秒 (175 帧)', approxSeconds: 7.29 },
  { length: 243, label: '约 10.1 秒 (243 帧)', approxSeconds: 10.13 },
  { length: 362, label: '约 15.1 秒 (362 帧)', approxSeconds: 15.08 },
] as const;

export const MINIMAX_H3_DIRECTOR_RESOLUTIONS = [
  { label: '896×512 (横屏)', width: 896, height: 512 },
  { label: '1280×736 (高清)', width: 1280, height: 736 },
  { label: '512×896 (竖屏)', width: 512, height: 896 },
  { label: '768×768 (方屏)', width: 768, height: 768 },
] as const;

export const MINIMAX_H3_DIRECTOR_LENGTHS = [56, 73, 90, 107, 124, 141] as const;

export function snapToMultipleOf32(value: number): number {
  const clamped = Math.min(Math.max(Math.round(value), 256), 1920);
  return Math.round(clamped / 32) * 32;
}

export function snapToMiniMaxFrameGrid(value: number): number {
  const clamped = Math.min(Math.max(Math.round(value), 56), 362);
  const k = Math.max(3, Math.round((clamped - 5) / 17));
  return Math.min(362, k * 17 + 5);
}

export interface MiniMaxH3WeightSelection {
  dit: string;
  textEncoder: string;
  videoVae: string;
  audioVae: string;
  lora: string | null;
}

export function resolveMiniMaxH3WeightSelection(
  gpuModel: string | null | undefined,
  mode: MiniMaxH3StudioMode,
  turboMode: MiniMaxH3TurboMode,
): MiniMaxH3WeightSelection {
  const deploymentWorkflow: MiniMaxH3Workflow =
    mode === 'ref2va' ? 'ref2va' : 'fl2va';

  const files = resolveMiniMaxH3Files(gpuModel, {
    templateId: 'minimax-h3',
    workflow: deploymentWorkflow,
    driveModelDir: '/content/drive/MyDrive/colab-models/minimax-h3',
    driveCacheMode: 'nvme-sync',
    turboMode,
    enableCharacterSwapLora: false,
    attentionMode: 'sdpa-flash',
    enableAdaptiveCache: false,
    enableClipCache: false,
    enableTorchCompile: false,
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  });

  const dit =
    files.find((f) => f.comfySubdir === 'diffusion_models')?.filename ??
    `minimax_h3_${deploymentWorkflow}_pruned_int8_convrot.safetensors`;
  const textEncoder =
    files.find((f) => f.comfySubdir === 'text_encoders')?.filename ??
    'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors';
  const videoVae =
    files.find(
      (f) => f.comfySubdir === 'vae' && f.filename.includes('video_vae'),
    )?.filename ?? 'minimax_h3_video_vae_fp16.safetensors';
  const audioVae =
    files.find(
      (f) => f.comfySubdir === 'vae' && f.filename.includes('audio_vae'),
    )?.filename ?? 'minimax_h3_audio_vae_fp32.safetensors';
  const lora =
    files.find((f) => f.comfySubdir === 'loras')?.filename ?? null;

  return {
    dit,
    textEncoder,
    videoVae,
    audioVae,
    lora,
  };
}

export interface BuildMiniMaxH3WorkflowOptions {
  params: MiniMaxH3GenerateParams;
  weights: MiniMaxH3WeightSelection;
  uploadedRefFilenames?: string[];
  uploadedRefVideoFilenames?: string[];
  uploadedFirstFrameFilename?: string;
  uploadedLastFrameFilename?: string;
  refImageInputPrefix?: string;
  refImageInputStartIndex?: number;
  refVideoInputPrefix?: string;
  refVideoInputStartIndex?: number;
  refVideoAudioInputPrefix?: string;
  refVideoAudioInputStartIndex?: number;
  characterSwapLoraName?: string | null;
  filenamePrefix: string;
  useScopedSagePatch: boolean;
}

export function buildMiniMaxH3ComfyWorkflow(
  opts: BuildMiniMaxH3WorkflowOptions,
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const { params, weights } = opts;
  const seed = resolveWorkflowSeed(params.seed);
  const steps =
    params.turboMode === 'turbo-4step'
      ? 4
      : params.turboMode === 'turbo-8step'
        ? 8
        : 30;
  const isTurbo = params.turboMode !== 'base-30step' && Boolean(weights.lora);

  const nodes: Record<
    string,
    { class_type: string; inputs: Record<string, unknown> }
  > = {
    '1': {
      class_type: 'UNETLoader',
      inputs: {
        unet_name: weights.dit,
        weight_dtype: 'default',
      },
    },
  };

  let sigmaInputNode = '1';
  if (isTurbo && weights.lora) {
    nodes['2'] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: ['1', 0],
        lora_name: weights.lora,
        strength_model: 1.0,
      },
    };
    sigmaInputNode = '2';
  }

  if (
    params.mode === 'ref2va' &&
    params.enableCharacterSwapLora &&
    opts.characterSwapLoraName
  ) {
    nodes['2b'] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: [sigmaInputNode, 0],
        lora_name: opts.characterSwapLoraName,
        strength_model: params.characterSwapLoraStrength,
      },
    };
    sigmaInputNode = '2b';
  }

  nodes['3'] = {
    class_type: 'MiniMaxH3SigmaShift',
    inputs: {
      model: [sigmaInputNode, 0],
      shift_video: 12.0,
      shift_audio: 3.0,
    },
  };

  let modelNode = '3';
  if (opts.useScopedSagePatch) {
    nodes['4'] = {
      class_type: 'MiniMaxH3MemoryEfficientSageAttentionPatch',
      inputs: {
        model: ['3', 0],
      },
    };
    modelNode = '4';
  }

  nodes['5'] = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: weights.textEncoder,
      type: 'minimax',
      device: 'default',
    },
  };

  nodes['6'] = {
    class_type: 'VAELoader',
    inputs: {
      vae_name: weights.videoVae,
    },
  };

  nodes['7'] = {
    class_type: 'VAELoader',
    inputs: {
      vae_name: weights.audioVae,
    },
  };

  if (params.mode === 'ref2va') {
    const refNames = (opts.uploadedRefFilenames ?? []).filter(Boolean);
    const refVideoNames = (opts.uploadedRefVideoFilenames ?? []).filter(Boolean);
    if (refNames.length === 0 && refVideoNames.length === 0) {
      throw new Error('Ref2VA 模式必须提供至少 1 张参考图或 1 段参考视频');
    }

    const refImagePrefix = opts.refImageInputPrefix ?? 'ref_images.ref_image_';
    const refImageStart = opts.refImageInputStartIndex ?? 0;
    const refVideoPrefix = opts.refVideoInputPrefix ?? 'ref_videos.ref_video_';
    const refVideoStart = opts.refVideoInputStartIndex ?? 0;
    const refVideoAudioPrefix =
      opts.refVideoAudioInputPrefix ?? 'ref_video_audios.ref_video_audio_';
    const refVideoAudioStart = opts.refVideoAudioInputStartIndex ?? 0;

    const refInputs: Record<string, unknown> = {
      clip: ['5', 0],
      vae: ['6', 0],
      audio_vae: ['7', 0],
      prompt: params.prompt,
      width: params.width,
      height: params.height,
      length: params.length,
      ref_image_size: params.refImageSize,
    };

    refNames.slice(0, 3).forEach((filename, idx) => {
      const loadNodeId = String(80 + idx);
      nodes[loadNodeId] = {
        class_type: 'LoadImage',
        inputs: {
          image: filename,
        },
      };
      refInputs[`${refImagePrefix}${refImageStart + idx}`] = [loadNodeId, 0];
    });

    refVideoNames.slice(0, 3).forEach((videoFilename, idx) => {
      const loadVideoId = String(90 + idx);
      const compNodeId = String(95 + idx);
      nodes[loadVideoId] = {
        class_type: 'LoadVideo',
        inputs: {
          file: videoFilename,
        },
      };
      nodes[compNodeId] = {
        class_type: 'GetVideoComponents',
        inputs: {
          video: [loadVideoId, 0],
        },
      };
      refInputs[`${refVideoPrefix}${refVideoStart + idx}`] = [compNodeId, 0];
      if (params.keepRefVideoAudio) {
        refInputs[`${refVideoAudioPrefix}${refVideoAudioStart + idx}`] = [
          compNodeId,
          1,
        ];
      }
    });

    nodes['10'] = {
      class_type: 'MiniMaxH3ReferenceToVideo',
      inputs: refInputs,
    };
  } else {
    const i2vInputs: Record<string, unknown> = {
      clip: ['5', 0],
      vae: ['6', 0],
      prompt: params.prompt,
      width: params.width,
      height: params.height,
      length: params.length,
    };

    if (params.mode === 'fl2va' && opts.uploadedFirstFrameFilename) {
      nodes['80'] = {
        class_type: 'LoadImage',
        inputs: { image: opts.uploadedFirstFrameFilename },
      };
      i2vInputs.first_frame = ['80', 0];
    }

    if (params.mode === 'fl2va' && opts.uploadedLastFrameFilename) {
      nodes['81'] = {
        class_type: 'LoadImage',
        inputs: { image: opts.uploadedLastFrameFilename },
      };
      i2vInputs.last_frame = ['81', 0];
    }

    nodes['10'] = {
      class_type: 'MiniMaxH3ImageToVideo',
      inputs: i2vInputs,
    };
  }

  if (isTurbo) {
    nodes['11'] = {
      class_type: 'BasicGuider',
      inputs: {
        model: [modelNode, 0],
        conditioning: ['10', 0],
      },
    };
  } else {
    nodes['10b'] = {
      class_type: 'ConditioningZeroOut',
      inputs: {
        conditioning: ['10', 0],
      },
    };
    nodes['11'] = {
      class_type: 'CFGGuider',
      inputs: {
        model: [modelNode, 0],
        positive: ['10', 0],
        negative: ['10b', 0],
        cfg: params.cfg,
      },
    };
  }

  nodes['12'] = {
    class_type: 'RandomNoise',
    inputs: {
      noise_seed: seed,
    },
  };

  nodes['13'] = {
    class_type: 'KSamplerSelect',
    inputs: {
      sampler_name: 'euler',
    },
  };

  nodes['14'] = {
    class_type: 'BasicScheduler',
    inputs: {
      model: [modelNode, 0],
      scheduler: 'simple',
      steps,
      denoise: 1.0,
    },
  };

  nodes['15'] = {
    class_type: 'SamplerCustomAdvanced',
    inputs: {
      noise: ['12', 0],
      guider: ['11', 0],
      sampler: ['13', 0],
      sigmas: ['14', 0],
      latent_image: ['10', 1],
    },
  };

  nodes['16'] = {
    class_type: 'LTXVSeparateAVLatent',
    inputs: {
      av_latent: ['15', 0],
    },
  };

  nodes['17'] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: ['16', 0],
      vae: ['6', 0],
    },
  };

  nodes['18'] = {
    class_type: 'VAEDecodeAudio',
    inputs: {
      samples: ['16', 1],
      vae: ['7', 0],
    },
  };

  nodes['19'] = {
    class_type: 'CreateVideo',
    inputs: {
      images: ['17', 0],
      audio: ['18', 0],
      fps: 24.0,
      bit_depth: 'auto',
      color_space: 'sRGB',
      chroma_subsampling: 'auto',
      codec: 'none',
    },
  };

  nodes['20'] = {
    class_type: 'SaveVideo',
    inputs: {
      video: ['19', 0],
      filename_prefix: opts.filenamePrefix,
      format: 'mp4',
      'format.codec': 'auto',
    },
  };

  return nodes;
}
