import { describe, expect, it } from 'vitest';
import {
  MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME,
  MINIMAX_H3_CHARACTER_SWAP_LORA_REPO,
  MINIMAX_H3_GPU_PROFILES,
  MINIMAX_H3_HF_REPO,
  generateMiniMaxH3CliSteps,
  generateMiniMaxH3Notebook,
  generateMiniMaxH3PythonScript,
  getMiniMaxH3AccelerationAdvice,
  getMiniMaxH3GpuProfile,
  resolveMiniMaxH3Files,
} from '@/lib/deployments/minimax-h3';
import {
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

describe('MiniMax-H3 deployment module', () => {
  it('maps all 5 Colab GPUs with accurate VRAM tiers, L4 single-shape rule, and T4 warning', () => {
    expect(MINIMAX_H3_GPU_PROFILES.map((p) => p.gpuModel)).toEqual([
      'G4',
      'H100',
      'A100',
      'L4',
      'T4',
    ]);

    const g4 = getMiniMaxH3GpuProfile('G4');
    expect(g4.tier).toBe('recommended');
    expect(g4.recommendedHighMem).toBe(true);
    expect(g4.recommendedDriveMode).toBe('drive-symlink');

    const a100 = getMiniMaxH3GpuProfile('A100');
    expect(a100.tier).toBe('balanced');
    expect(a100.recommendedDriveMode).toBe('nvme-sync');

    const l4 = getMiniMaxH3GpuProfile('L4');
    expect(l4.supportsHighMem).toBe(false);
    expect(l4.recommendedHighMem).toBe(false);
    expect(l4.launchVramFlag).toBe('--lowvram');

    const t4 = getMiniMaxH3GpuProfile('T4');
    expect(t4.tier).toBe('not-recommended');
    expect(t4.warning).toContain('T4');
  });

  it('resolves exact Comfy-Org/MiniMax-H3 root subfolder paths without split_files/', () => {
    const g4Files = resolveMiniMaxH3Files('G4', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      workflow: 'fl2va',
      turboMode: 'turbo-8step',
    });

    expect(g4Files.every((f) => f.repoId === MINIMAX_H3_HF_REPO)).toBe(true);
    expect(g4Files.every((f) => !f.hfPath.includes('split_files/'))).toBe(true);
    expect(g4Files.map((f) => f.hfPath)).toEqual([
      'diffusion_models/minimax_h3_fl2va_pruned_fp8_scaled.safetensors',
      'text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
      'vae/minimax_h3_video_vae_fp16.safetensors',
      'vae/minimax_h3_audio_vae_fp32.safetensors',
      'loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors',
    ]);

    const l4Ref4Step = resolveMiniMaxH3Files('L4', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      workflow: 'ref2va',
      turboMode: 'turbo-4step',
    });
    expect(l4Ref4Step.map((f) => f.hfPath)).toEqual([
      'diffusion_models/minimax_h3_ref2va_pruned_w6a8.safetensors',
      'text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors',
      'vae/minimax_h3_video_vae_int8_convrot.safetensors',
      'vae/minimax_h3_audio_vae_fp32.safetensors',
      'loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
    ]);

    const baseFiles = resolveMiniMaxH3Files('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      turboMode: 'base-30step',
    });
    expect(baseFiles).toHaveLength(4);
    expect(baseFiles.some((f) => f.comfySubdir === 'loras')).toBe(false);
  });

  it('rejects Drive path traversal, shell injection, and non-MyDrive directories', () => {
    expect(
      driveModelDirSchema.safeParse(
        '/content/drive/MyDrive/colab-models/minimax-h3',
      ).success,
    ).toBe(true);

    for (const badPath of [
      '/content/drive/MyDrive/../secrets',
      '/content/drive/MyDrive/models;rm -rf /',
      '/content/drive/MyDrive/$(whoami)',
      '/tmp/minimax-h3',
      '/content/drive/MyDrive',
    ]) {
      expect(driveModelDirSchema.safeParse(badPath).success).toBe(false);
    }
  });

  it('generates safe Python deployment script without global --use-sage-attention', () => {
    const nvmeScript = generateMiniMaxH3PythonScript('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      driveCacheMode: 'nvme-sync',
      enableHfTransfer: true,
    });

    expect(nvmeScript).not.toContain('--use-sage-attention');
    expect(nvmeScript).toContain('[SKIP cached in Drive]');
    expect(nvmeScript).toContain('HF_HUB_ENABLE_HF_TRANSFER');
    expect(nvmeScript).toContain('rsync');
    expect(nvmeScript).toContain('/content/cache/minimax-h3');
    expect(nvmeScript).toContain('def stop_existing_process(');
    expect(nvmeScript).toContain('stop_existing_process(["-x", "llama-server"], "llama-server")');
    expect(nvmeScript).toContain('shlex.join(');
    expect(nvmeScript).toContain('json.dumps(ACTIVE_MODEL_DIR)');
    expect(nvmeScript).not.toContain('local_dir_use_symlinks');
    expect(nvmeScript).toContain('subprocess.Popen(');
    expect(nvmeScript).toContain('torch.cuda.is_available()');

    const symlinkScript = generateMiniMaxH3PythonScript('G4', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      driveCacheMode: 'drive-symlink',
    });

    expect(symlinkScript).not.toContain('--use-sage-attention');
    expect(symlinkScript).toContain('DRIVE_CACHE_MODE = "drive-symlink"');
    expect(symlinkScript).toContain(
      'ACTIVE_MODEL_DIR = "/content/drive/MyDrive/colab-models/minimax-h3"',
    );
    expect(symlinkScript).toContain('"--highvram"');
  });

  it('generates valid 4-cell nbformat 4.5 notebook and verified CLI steps', () => {
    const rawNb = generateMiniMaxH3Notebook('L4', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      driveCacheMode: 'nvme-sync',
    });
    const nb = JSON.parse(rawNb) as {
      nbformat: number;
      cells: Array<{ cell_type: string; source: string[] }>;
    };

    expect(nb.nbformat).toBe(4);
    expect(nb.cells).toHaveLength(4);
    expect(rawNb).not.toContain('--use-sage-attention');

    const steps = generateMiniMaxH3CliSteps({
      sessionName: 'h3-g4-01',
      gpuModel: 'G4',
      highMem: true,
      config: DEFAULT_MINIMAX_H3_DEPLOYMENT,
    });
    expect(steps.map((s) => s.command).join('\n')).toContain(
      'colab new -s h3-g4-01 --gpu G4 --high-mem',
    );
    expect(steps.map((s) => s.command).join('\n')).toContain(
      'colab drivemount -s h3-g4-01 /content/drive',
    );
    expect(steps.map((s) => s.command).join('\n')).toContain('--timeout 0');
    expect(steps.map((s) => s.command).join('\n')).toContain(
      'colab ssh --proxy-mode -s h3-g4-01',
    );

    const advice = getMiniMaxH3AccelerationAdvice('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      turboMode: 'turbo-4step',
      enableAdaptiveCache: true,
    });
    expect(advice.some((a) => a.id === 'scoped-sage-attention')).toBe(true);
    expect(advice.find((a) => a.id === 'turbo-lora')?.pitfall).toBeTruthy();
  });

  it('appends Simzy/MiniMax-H3-Character-Swap-LoRA with staged download when enabled', () => {
    const files = resolveMiniMaxH3Files('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      workflow: 'ref2va',
      turboMode: 'turbo-4step',
      enableCharacterSwapLora: true,
    });

    const swapEntry = files.find(
      (f) => f.filename === MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME,
    );
    expect(swapEntry).toBeDefined();
    expect(swapEntry?.repoId).toBe(MINIMAX_H3_CHARACTER_SWAP_LORA_REPO);
    expect(swapEntry?.comfySubdir).toBe('loras');
    expect(swapEntry?.fallbackPattern).toBeTruthy();

    const py = generateMiniMaxH3PythonScript('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      workflow: 'ref2va',
      enableCharacterSwapLora: true,
    });
    expect(py).toContain(MINIMAX_H3_CHARACTER_SWAP_LORA_REPO);
    expect(py).toContain('_hf_stage');
    expect(py).toContain('HfApi');
    expect(py).not.toContain('--use-sage-attention');

    const nb = generateMiniMaxH3Notebook('A100', {
      ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
      workflow: 'ref2va',
      enableCharacterSwapLora: true,
    });
    expect(nb).toContain(MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME);
    expect(nb).toContain('_hf_stage');
    expect(nb).not.toContain('--use-sage-attention');

    // Verify hf_transfer env vars precede huggingface_hub import in both Python script and Notebook Cell 3
    expect(py.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      py.indexOf('from huggingface_hub import'),
    );
    const parsedNb = JSON.parse(nb) as {
      cells: Array<{ source: string[] }>;
    };
    const cell3Text = parsedNb.cells[2].source.join('');
    expect(cell3Text.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      cell3Text.indexOf('from huggingface_hub import'),
    );
  });
});
