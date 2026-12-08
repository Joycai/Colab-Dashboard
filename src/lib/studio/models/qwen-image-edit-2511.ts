import { resolveQwenEdit2511Files } from '@/lib/deployments/qwen-image-edit-2511';
import {
  DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
  type QwenImageEdit2511QuantPreset,
} from '@/lib/schemas/deployment';
import type {
  CharacterStudioTask,
  QwenImageEdit2511GenerateParams,
  StudioLoraSelection,
} from '@/lib/schemas/studio';

export interface QwenEdit2511ResolutionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  note: string;
}

export const QWEN_EDIT_2511_RESOLUTION_PRESETS: readonly QwenEdit2511ResolutionPreset[] =
  [
    {
      id: 'auto-match',
      label: '自动匹配底图尺寸 (0×0)',
      width: 0,
      height: 0,
      note: '保持与主底图完全一致的长宽比与分辨率（VAEEncode 直传）',
    },
    {
      id: '1x1-1024',
      label: '1:1 标准 (1024×1024)',
      width: 1024,
      height: 1024,
      note: '换装与一致性最稳基准分辨率',
    },
    {
      id: '3x4-portrait',
      label: '3:4 电商人像 (896×1152)',
      width: 896,
      height: 1152,
      note: '模特全身 / 半身换装推荐比例',
    },
    {
      id: '4x3-landscape',
      label: '4:3 横幅 (1152×896)',
      width: 1152,
      height: 896,
      note: '场景对照与角色设定图常用比例',
    },
    {
      id: '16x9-wide',
      label: '16:9 宽屏 (1344×768)',
      width: 1344,
      height: 768,
      note: '电影感宽画幅场景合成',
    },
    {
      id: '1536-hd',
      label: '1:1 高清 (1536×1536)',
      width: 1536,
      height: 1536,
      note: '更高面料与面部细节（建议 A100 / G4）',
    },
  ] as const;

export interface CommunityLoraCatalogItem {
  id: string;
  label: string;
  filename: string;
  repoId: string;
  recommendedTasks: CharacterStudioTask[];
  defaultStrength: number;
  description: string;
}

export const QWEN_EDIT_2511_COMMUNITY_LORAS: readonly CommunityLoraCatalogItem[] =
  [
    {
      id: 'lightning-4step',
      label: '4-Step Lightning 极速加速',
      filename: 'Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors',
      repoId: 'lightx2v/Qwen-Image-Edit-2511-Lightning',
      recommendedTasks: [
        'character-swap',
        'outfit-swap',
        'consistency',
        'extract-outfit',
      ],
      defaultStrength: 1.0,
      description: '4 步 CFG-1 极速出图（~10x 提速）；若关闭建议将步数提高到 20~30',
    },
    {
      id: 'bfs-head-swap',
      label: 'BFS Head Swap v5 (换人/换头)',
      filename: 'bfs_head_v5_2511_merged_version_rank_16_fp16.safetensors',
      repoId: 'Alissonerdx/BFS-Best-Face-Swap',
      recommendedTasks: ['character-swap'],
      defaultStrength: 1.0,
      description: '无遮罩高精度换人/换头，保持原图姿势光影同时高度还原目标脸型与发型',
    },
    {
      id: 'multiple-angles',
      label: 'Multiple-Angles 多视角一致性',
      filename: 'qwen-image-edit-2511-multiple-angles-lora.safetensors',
      repoId: 'fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA',
      recommendedTasks: ['consistency'],
      defaultStrength: 1.0,
      description: '保持同一角色 ID 旋转视角、俯仰角及生成三视图设定稿',
    },
    {
      id: 'extract-outfit',
      label: 'Extract-Outfit 服装平铺提取',
      filename: 'QIE-2511-Extract-Outfit-4200.safetensors',
      repoId: 'prithivMLmods/QIE-2511-Extract-Outfit',
      recommendedTasks: ['extract-outfit'],
      defaultStrength: 1.0,
      description: '将模特身上穿搭一键剥离为干净纯色背景服装平铺参考图',
    },
  ] as const;

export function getRecommendedQwenLorasForTask(
  task: CharacterStudioTask,
  includeLightning = true,
): StudioLoraSelection[] {
  return QWEN_EDIT_2511_COMMUNITY_LORAS.filter((item) => {
    if (item.id === 'lightning-4step') {
      return includeLightning;
    }
    return item.recommendedTasks.includes(task);
  }).map((item) => ({
    name: item.filename,
    strength: item.defaultStrength,
    enabled: true,
  }));
}

export interface AnglePresetOption {
  id: string;
  label: string;
  qwenClause: string;
  minimaxClause: string;
}

export const CONSISTENCY_ANGLE_PRESETS: readonly AnglePresetOption[] = [
  {
    id: 'front-3q',
    label: '前侧 45° 半身',
    qwenClause:
      'Rotate camera to a front three-quarter 45-degree angle medium portrait view, keeping identical facial identity, hairstyle, and outfit details.',
    minimaxClause:
      '转为前侧 45° 半身特写镜头，严格保持<Picture 1>人物五官、发型与服装配饰完全一致。',
  },
  {
    id: 'side-90',
    label: '正侧面 90° 全身',
    qwenClause:
      'Generate a full-body 90-degree side profile view of the exact same character in the same outfit against a clean studio background.',
    minimaxClause:
      '转为正侧面 90° 全身视角，保持<Picture 1>人物身份特征、身材比例与服装细节一致，干净棚拍背景。',
  },
  {
    id: 'back-view',
    label: '背面视角',
    qwenClause:
      'Show the back view of the exact same person wearing the identical outfit and hairstyle.',
    minimaxClause:
      '展示<Picture 1>同一人物的背面视角，发型轮廓与服装背面剪裁结构自然延续并完全一致。',
  },
  {
    id: 'sheet-3view',
    label: '三视图设定稿',
    qwenClause:
      'Create a clean character turnaround sheet showing front view, side view, and back view side by side on a neutral background with consistent identity and outfit.',
    minimaxClause:
      '生成<Picture 1>的角色三视图设定稿（正面、侧面、背面并排展示），浅灰纯色背景，五官与服装纹理高度统一。',
  },
] as const;

export function buildCharacterTaskPromptTemplate(
  engine: 'qwen-image-edit-2511' | 'minimax-h3-image',
  task: CharacterStudioTask,
  opts: {
    lockBackground?: boolean;
    headOnlyKeepOutfit?: boolean;
  } = {},
): string {
  const lockBg = opts.lockBackground ?? true;
  const headOnly = opts.headOnlyKeepOutfit ?? true;

  if (engine === 'qwen-image-edit-2511') {
    if (task === 'character-swap') {
      const outfitRule = headOnly
        ? 'preserve the exact clothing, body pose, framing, lighting, and background of image1'
        : 'replace both the person and outfit in image1 with image2 while keeping the pose, lighting, and background of image1';
      return `Replace the head and facial identity of the person in image1 with the character from image2, ${outfitRule}. Natural skin tone and hair boundary blending.`;
    }
    if (task === 'outfit-swap') {
      const bgClause = lockBg
        ? 'Keep the person face, hairstyle, body pose, lighting, and background from image1 completely unchanged.'
        : 'Keep the person face, hairstyle, and pose from image1 unchanged, placing them in an editorial studio scene matching the garment lighting.';
      return `Dress the person in image1 in the complete outfit and fabric details shown in image2. ${bgClause}`;
    }
    if (task === 'extract-outfit') {
      return 'Extract the clothing from image1 and create a clean flat lay studio mockup on a pure white background, preserving exact fabric texture, folds, and logos.';
    }
    return 'Maintain the exact facial identity, hairstyle, and outfit of the character in image1 while adjusting camera angle to a front three-quarter studio portrait with consistent lighting.';
  }

  // MiniMax-H3-Image uses <Picture 1>, <Picture 2>, ...
  if (task === 'character-swap') {
    return headOnly
      ? '将<Picture 1>中的人物面部与发型替换为<Picture 2>中的角色，保持<Picture 1>的服装穿搭、身体动作、光影色调与背景场景完全不变，边缘融合自然无违和感。'
      : '将<Picture 1>中的人物主体替换为<Picture 2>中的角色与穿搭造型，保留<Picture 1>的动作构图、环境光照与背景场景。';
  }
  if (task === 'outfit-swap') {
    return lockBg
      ? '保留<Picture 1>中的人物长相、发型、动作姿势与原背景环境完全不变，将其身上的服装替换为<Picture 2>中的款式、面料质感与剪裁细节，光影自然贴合。'
      : '保持<Picture 1>中的人物面部特征与体态，为其换上<Picture 2>中的全套服装，配合电影级棚拍柔和光影。';
  }
  if (task === 'extract-outfit') {
    return '精准提取<Picture 1>中人物穿着的全套服装，去除人物身体与原有背景，在纯净浅灰背景上生成高清平铺服装展示图，保留面料纹理与细节。';
  }
  return '严格保持<Picture 1>中人物的五官特征、发色与穿搭服装一致，生成前侧 45° 半身棚拍视角高清写实肖像。';
}

export interface QwenEdit2511WeightSelection {
  dit: string;
  textEncoder: string;
  vae: string;
}

export function resolveQwenEdit2511WeightSelection(
  gpuModel: string | null | undefined,
  quantPreset: QwenImageEdit2511QuantPreset = 'auto',
): QwenEdit2511WeightSelection {
  const files = resolveQwenEdit2511Files(gpuModel, {
    templateId: 'qwen-image-edit-2511',
    defaultTask: 'outfit-swap',
    quantPreset,
    enableLightningLora: true,
    enableHeadSwapLora: true,
    enableMultiAngleLora: true,
    enableExtractOutfitLora: true,
    driveModelDir: DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
    driveCacheMode: 'nvme-sync',
    attentionMode: 'sdpa-flash',
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  });

  return {
    dit:
      files.find((f) => f.comfySubdir === 'diffusion_models')?.filename ??
      'qwen_image_edit_2511_fp8mixed.safetensors',
    textEncoder:
      files.find((f) => f.comfySubdir === 'text_encoders')?.filename ??
      'qwen_2.5_vl_7b_fp8_scaled.safetensors',
    vae:
      files.find((f) => f.comfySubdir === 'vae')?.filename ??
      'qwen_image_vae.safetensors',
  };
}

export interface BuildQwenEdit2511WorkflowOptions {
  params: QwenImageEdit2511GenerateParams;
  weights: QwenEdit2511WeightSelection;
  uploadedRefFilenames: string[];
  filenamePrefix: string;
  useMultiRefMethod?: boolean;
}

export function buildQwenImageEdit2511ComfyWorkflow(
  opts: BuildQwenEdit2511WorkflowOptions,
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const { params, weights, uploadedRefFilenames } = opts;
  if (uploadedRefFilenames.length === 0) {
    throw new Error('Qwen-Image-Edit-2511 工作流至少需要 1 张已上传输入图');
  }

  const seed = params.seed ?? Math.floor(Math.random() * 2_000_000_000);
  const enabledLoras = (params.loras ?? []).filter(
    (item) => item.enabled && item.strength > 0,
  );
  const useMultiRefMethod = opts.useMultiRefMethod ?? true;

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

  let modelOutNode = '1';
  enabledLoras.forEach((lora, idx) => {
    const loraNodeId = String(20 + idx);
    nodes[loraNodeId] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: [modelOutNode, 0],
        lora_name: lora.name,
        strength_model: lora.strength,
      },
    };
    modelOutNode = loraNodeId;
  });

  nodes['2'] = {
    class_type: 'ModelSamplingAuraFlow',
    inputs: {
      model: [modelOutNode, 0],
      shift: params.shift,
    },
  };

  nodes['3'] = {
    class_type: 'CFGNorm',
    inputs: {
      model: ['2', 0],
      strength: 1.0,
    },
  };

  nodes['4'] = {
    class_type: 'CLIPLoader',
    inputs: {
      clip_name: weights.textEncoder,
      type: 'qwen_image',
      device: 'default',
    },
  };

  nodes['5'] = {
    class_type: 'VAELoader',
    inputs: {
      vae_name: weights.vae,
    },
  };

  const posInputs: Record<string, unknown> = {
    clip: ['4', 0],
    vae: ['5', 0],
    prompt: params.prompt,
  };

  uploadedRefFilenames.slice(0, 3).forEach((filename, idx) => {
    const loadId = String(80 + idx);
    nodes[loadId] = {
      class_type: 'LoadImage',
      inputs: {
        image: filename,
      },
    };
    posInputs[`image${idx + 1}`] = [loadId, 0];
  });

  nodes['10'] = {
    class_type: 'TextEncodeQwenImageEditPlus',
    inputs: posInputs,
  };

  let posCondNode = '10';
  if (useMultiRefMethod) {
    nodes['10p'] = {
      class_type: 'FluxKontextMultiReferenceLatentMethod',
      inputs: {
        conditioning: ['10', 0],
        reference_latents_method: 'index_timestep_zero',
      },
    };
    posCondNode = '10p';
  }

  let negCondNode = '10n';
  if (params.cfg <= 1.0) {
    nodes['10n'] = {
      class_type: 'ConditioningZeroOut',
      inputs: {
        conditioning: [posCondNode, 0],
      },
    };
  } else {
    const negInputs: Record<string, unknown> = {
      clip: ['4', 0],
      vae: ['5', 0],
      prompt: '',
      image1: ['80', 0],
      ...(uploadedRefFilenames[1] ? { image2: ['81', 0] } : {}),
      ...(uploadedRefFilenames[2] ? { image3: ['82', 0] } : {}),
    };
    nodes['10n_raw'] = {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: negInputs,
    };
    if (useMultiRefMethod) {
      nodes['10n'] = {
        class_type: 'FluxKontextMultiReferenceLatentMethod',
        inputs: {
          conditioning: ['10n_raw', 0],
          reference_latents_method: 'index_timestep_zero',
        },
      };
    } else {
      negCondNode = '10n_raw';
    }
  }

  if (params.width === 0 && params.height === 0) {
    nodes['11'] = {
      class_type: 'VAEEncode',
      inputs: {
        pixels: ['80', 0],
        vae: ['5', 0],
      },
    };
  } else {
    nodes['11'] = {
      class_type: 'EmptySD3LatentImage',
      inputs: {
        width: params.width,
        height: params.height,
        batch_size: 1,
      },
    };
  }

  nodes['12'] = {
    class_type: 'KSampler',
    inputs: {
      model: ['3', 0],
      positive: [posCondNode, 0],
      negative: [negCondNode, 0],
      latent_image: ['11', 0],
      seed,
      steps: params.steps,
      cfg: params.cfg,
      sampler_name: 'euler',
      scheduler: 'simple',
      denoise: 1.0,
    },
  };

  nodes['13'] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: ['12', 0],
      vae: ['5', 0],
    },
  };

  nodes['14'] = {
    class_type: 'SaveImage',
    inputs: {
      images: ['13', 0],
      filename_prefix: opts.filenamePrefix,
    },
  };

  return nodes;
}
