import { describe, expect, it } from 'vitest';
import {
  MINIMAX_H3_IMAGE_GPU_PROFILES,
  MINIMAX_H3_IMAGE_HF_REPO,
  generateMiniMaxH3ImageCliSteps,
  generateMiniMaxH3ImageNotebook,
  generateMiniMaxH3ImagePythonScript,
  getMiniMaxH3ImageGpuProfile,
  getMiniMaxH3ImageOptimizationAdvice,
  resolveEffectiveImageQuant,
  resolveMiniMaxH3ImageFiles,
} from '@/lib/deployments/minimax-h3-image';
import { DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT } from '@/lib/schemas/deployment';

describe('MiniMax-H3-Image deployment module', () => {
  it('maps all 5 Colab GPUs with accurate VRAM tiers, L4 single-shape rule, and T4 warning', () => {
    expect(MINIMAX_H3_IMAGE_GPU_PROFILES.map((p) => p.gpuModel)).toEqual([
      'G4',
      'H100',
      'A100',
      'L4',
      'T4',
    ]);

    const g4 = getMiniMaxH3ImageGpuProfile('G4');
    expect(g4.tier).toBe('recommended');
    expect(g4.launchVramFlag).toBe('--highvram');
    expect(g4.recommendedDriveMode).toBe('drive-symlink');

    const a100 = getMiniMaxH3ImageGpuProfile('A100');
    expect(a100.tier).toBe('balanced');
    expect(a100.recommendedDriveMode).toBe('nvme-sync');

    const l4 = getMiniMaxH3ImageGpuProfile('L4');
    expect(l4.supportsHighMem).toBe(false);
    expect(l4.launchVramFlag).toBe('--lowvram');

    const t4 = getMiniMaxH3ImageGpuProfile('T4');
    expect(t4.tier).toBe('not-recommended');
    expect(t4.warning).toContain('T4');
  });

  it('resolves effective quantization and Comfy-Org/MiniMax-H3-Image files including Prompt Enhancers', () => {
    expect(resolveEffectiveImageQuant('G4', 'auto')).toBe('int8_convrot');
    expect(resolveEffectiveImageQuant('A100', 'auto')).toBe('int8_convrot');
    expect(resolveEffectiveImageQuant('L4', 'auto')).toBe('w4a8');
    expect(resolveEffectiveImageQuant('G4', 'bf16')).toBe('bf16');

    const a100Auto = resolveMiniMaxH3ImageFiles('A100', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      quantPreset: 'auto',
      promptEnhancer: 'none',
    });
    expect(a100Auto.every((f) => f.repoId === MINIMAX_H3_IMAGE_HF_REPO)).toBe(
      true,
    );
    expect(a100Auto.map((f) => f.hfPath)).toEqual([
      'diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors',
      'text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
      'vae/minimax_h3_image_vae_fp16.safetensors',
    ]);

    const l4WithPe = resolveMiniMaxH3ImageFiles('L4', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      quantPreset: 'auto',
      promptEnhancer: 'qwen3.5-9b',
    });
    expect(l4WithPe.map((f) => f.hfPath)).toEqual([
      'diffusion_models/minimax_h3_image_pruned_w4a8.safetensors',
      'text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
      'vae/minimax_h3_image_vae_fp16.safetensors',
      'text_encoders/qwen3.5_9b_w4a8_gptq.safetensors',
    ]);

    const g4Bf16Pe = resolveMiniMaxH3ImageFiles('G4', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      quantPreset: 'bf16',
      promptEnhancer: 'qwen3.8-27b-pe',
    });
    expect(g4Bf16Pe.map((f) => f.hfPath)).toEqual([
      'diffusion_models/minimax_h3_image_pruned_bf16.safetensors',
      'text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
      'vae/minimax_h3_image_vae_fp16.safetensors',
      'text_encoders/qwen3.8_27b_minimax_h3_image_pe_w4a8_gptq.safetensors',
    ]);
  });

  it('generates safe Python script with Qwen3-VL reuse check and without global --use-sage-attention', () => {
    const script = generateMiniMaxH3ImagePythonScript('A100', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      driveCacheMode: 'nvme-sync',
      enableHfTransfer: true,
    });

    expect(script).not.toContain('--use-sage-attention');
    expect(script).toContain('SHARED_VIDEO_DRIVE_DIR');
    expect(script).toContain('[REUSE shared MiniMax-H3 cache]');
    expect(script).toContain('/content/cache/minimax-h3-image');
    expect(script).toContain('HF_HUB_ENABLE_HF_TRANSFER');
    expect(script).toContain('def stop_existing_process(');
    expect(script).toContain('stop_existing_process(["-x", "llama-server"], "llama-server")');
    expect(script).toContain('shlex.join(');
    expect(script).not.toContain('local_dir_use_symlinks');
    expect(script).toContain('subprocess.Popen(');
    expect(script).toContain('torch.cuda.is_available()');
    expect(script).toContain('_hf_stage');
    expect(script).toContain('shutil.move(str(dl_path), str(target_file))');
  });

  it('generates valid 4-cell nbformat 4.5 notebook and safe CLI steps', () => {
    const rawNb = generateMiniMaxH3ImageNotebook(
      'G4',
      DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
    );
    const nb = JSON.parse(rawNb) as {
      nbformat: number;
      cells: Array<{ cell_type: string; source: string[] }>;
    };
    expect(nb.nbformat).toBe(4);
    expect(nb.cells).toHaveLength(4);
    expect(rawNb).not.toContain('--use-sage-attention');

    const safeSteps = generateMiniMaxH3ImageCliSteps({
      sessionName: 'img-a100-01',
      gpuModel: 'A100',
      highMem: true,
      config: DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
    });
    expect(safeSteps.map((s) => s.command).join('\n')).toContain(
      'colab new -s img-a100-01 --gpu A100 --high-mem',
    );
    expect(safeSteps.map((s) => s.command).join('\n')).toContain(
      'deploy-minimax-h3-image.py --timeout 0',
    );

    const sanitizedSteps = generateMiniMaxH3ImageCliSteps({
      sessionName: '../bad;rm -rf /',
      gpuModel: 'L4',
    });
    expect(sanitizedSteps[0].command).toContain('minimax-img-01');

    const advice = getMiniMaxH3ImageOptimizationAdvice('L4', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      quantPreset: 'bf16',
    });
    expect(advice.find((a) => a.id === 'attention-and-safety')?.pitfall).toContain(
      'BF16',
    );

    // Verify hf_transfer env vars precede huggingface_hub import in both Python script and Notebook Cell 3
    const pyScript = generateMiniMaxH3ImagePythonScript('A100', {
      ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
      enableHfTransfer: true,
    });
    expect(pyScript.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      pyScript.indexOf('from huggingface_hub import'),
    );
    const nbParsed = JSON.parse(rawNb) as {
      cells: Array<{ source: string[] }>;
    };
    const cell3Text = nbParsed.cells[2].source.join('');
    expect(cell3Text.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      cell3Text.indexOf('from huggingface_hub import'),
    );
  });
});
