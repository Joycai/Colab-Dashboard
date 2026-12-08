import { resolveMiniMaxH3ImageFiles } from '@/lib/deployments/minimax-h3-image';
import {
  DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
  type MiniMaxH3ImageQuantPreset,
} from '@/lib/schemas/deployment';
import type { MiniMaxH3ImageGenerateParams } from '@/lib/schemas/studio';

export interface MiniMaxH3ImageResolutionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  note: string;
}

export const MINIMAX_H3_IMAGE_RESOLUTION_PRESETS: readonly MiniMaxH3ImageResolutionPreset[] =
  [
    {
      id: '2k-1x1',
      label: '1:1 2K 标准 (2048×2048)',
      width: 2048,
      height: 2048,
      note: '推荐默认尺寸 · 兼顾速度与细节',
    },
    {
      id: '2k-16x9',
      label: '16:9 2K 横图 (2560×1440)',
      width: 2560,
      height: 1440,
      note: '电影海报 / 横屏构图',
    },
    {
      id: '2k-9x16',
      label: '9:16 2K 竖图 (1440×2560)',
      width: 1440,
      height: 2560,
      note: '人物立绘 / 竖屏封面',
    },
    {
      id: '2k-4x3',
      label: '4:3 2K 经典 (2304×1728)',
      width: 2304,
      height: 1728,
      note: '插画与产品摄影常用比例',
    },
    {
      id: '4k-1x1',
      label: '1:1 4K 原生 16MP (4096×4096)',
      width: 4096,
      height: 4096,
      note: '16MP 极限直出（建议 A100 / H100 / G4）',
    },
    {
      id: '4k-16x9',
      label: '16:9 4K 超清 (4096×2304)',
      width: 4096,
      height: 2304,
      note: '4K 超清宽画幅直出',
    },
  ] as const;

export function snapImageDimensionTo32(value: number): number {
  if (value === 0) return 0;
  const clamped = Math.min(Math.max(Math.round(value), 512), 6400);
  return Math.round(clamped / 32) * 32;
}

export interface MiniMaxH3ImageWeightSelection {
  dit: string;
  textEncoder: string;
  vae: string;
}

export function resolveMiniMaxH3ImageWeightSelection(
  gpuModel: string | null | undefined,
  quantPreset: MiniMaxH3ImageQuantPreset = 'auto',
): MiniMaxH3ImageWeightSelection {
  const files = resolveMiniMaxH3ImageFiles(gpuModel, {
    templateId: 'minimax-h3-image',
    workflow: 't2i',
    quantPreset,
    promptEnhancer: 'none',
    driveModelDir: DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    attentionMode: 'sdpa-flash',
    enableClipCache: true,
    enableTorchCompile: false,
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  });

  const dit =
    files.find((f) => f.comfySubdir === 'diffusion_models')?.filename ??
    'minimax_h3_image_pruned_int8_convrot.safetensors';
  const textEncoder =
    files.find((f) => f.comfySubdir === 'text_encoders')?.filename ??
    'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors';
  const vae =
    files.find((f) => f.comfySubdir === 'vae')?.filename ??
    'minimax_h3_image_vae_fp16.safetensors';

  return {
    dit,
    textEncoder,
    vae,
  };
}

export interface BuildMiniMaxH3ImageWorkflowOptions {
  params: MiniMaxH3ImageGenerateParams;
  weights: MiniMaxH3ImageWeightSelection;
  uploadedRefFilenames?: string[];
  filenamePrefix: string;
  useScopedSagePatch: boolean;
  /** Default ComfyUI Autogrow slot key prefix (`images.image_`), overridable via /object_info. */
  imageInputPrefix?: string;
  /** Default starting index for autogrow image inputs (`1` -> `images.image_1`). */
  imageInputStartIndex?: number;
}

export function buildMiniMaxH3ImageComfyWorkflow(
  opts: BuildMiniMaxH3ImageWorkflowOptions,
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const { params, weights } = opts;
  const seed = params.seed ?? Math.floor(Math.random() * 2_000_000_000);
  const imageInputPrefix = opts.imageInputPrefix ?? 'images.image_';
  const imageInputStartIndex = opts.imageInputStartIndex ?? 1;

  const enabledLoras = (params.loras ?? []).filter(
    (item) => item.enabled && item.strength > 0,
  );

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

  let unetOutputNode = '1';
  enabledLoras.forEach((lora, idx) => {
    const loraNodeId = String(20 + idx);
    nodes[loraNodeId] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: [unetOutputNode, 0],
        lora_name: lora.name,
        strength_model: lora.strength,
      },
    };
    unetOutputNode = loraNodeId;
  });

  nodes['2'] = {
    class_type: 'ModelSamplingAuraFlow',
    inputs: {
      model: [unetOutputNode, 0],
      shift: params.shift,
    },
  };

  let modelNode = '2';
  if (opts.useScopedSagePatch) {
    nodes['3'] = {
      class_type: 'MiniMaxH3MemoryEfficientSageAttentionPatch',
      inputs: {
        model: ['2', 0],
      },
    };
    modelNode = '3';
  }

  nodes['4'] = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: weights.textEncoder,
      type: 'minimax',
      device: 'default',
    },
  };

  nodes['5'] = {
    class_type: 'VAELoader',
    inputs: {
      vae_name: weights.vae,
    },
  };

  const conditioningInputs: Record<string, unknown> = {
    clip: ['4', 0],
    vae: ['5', 0],
    prompt: params.prompt,
    width: params.width,
    height: params.height,
  };

  if (params.mode === 'edit') {
    const refNames = (opts.uploadedRefFilenames ?? []).filter(Boolean);
    if (refNames.length === 0) {
      throw new Error('多图编辑模式必须提供至少 1 张已上传参考图文件名');
    }
    refNames.slice(0, 16).forEach((filename, idx) => {
      const loadNodeId = String(80 + idx);
      nodes[loadNodeId] = {
        class_type: 'LoadImage',
        inputs: {
          image: filename,
        },
      };
      conditioningInputs[`${imageInputPrefix}${imageInputStartIndex + idx}`] = [
        loadNodeId,
        0,
      ];
    });
  }

  nodes['10'] = {
    class_type: 'MiniMaxH3ImageConditioning',
    inputs: conditioningInputs,
  };

  nodes['11'] = {
    class_type: 'BasicGuider',
    inputs: {
      model: [modelNode, 0],
      conditioning: ['10', 0],
    },
  };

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
      steps: params.steps,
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
    class_type: 'VAEDecode',
    inputs: {
      samples: ['15', 0],
      vae: ['5', 0],
    },
  };

  nodes['17'] = {
    class_type: 'SaveImage',
    inputs: {
      images: ['16', 0],
      filename_prefix: opts.filenamePrefix,
    },
  };

  return nodes;
}
