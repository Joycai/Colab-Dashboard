import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { llmRuntimePrepareRequestSchema } from '@/lib/schemas/llm';
import { studioRuntimePrepareRequestSchema } from '@/lib/schemas/studio';
import {
  cleanupSessionLlmResources,
  getLlmRuntimeSnapshot,
  startPrepareLlmRuntime,
} from '@/server/llm/runtime-orchestrator';
import {
  buildStudioPrepareScript,
  cleanupSessionStudioResources,
  getRuntimeSnapshot,
  startPrepareRuntime,
} from '@/server/studio/runtime-orchestrator';
import {
  buildSafeColabProxyCommand,
  findColabSshPublicKey,
} from '@/server/studio/tunnel-manager';

let tempHome: string;

beforeEach(async () => {
  tempHome = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-ssh-preflight-'));
});

afterEach(async () => {
  await fs.rm(tempHome, { recursive: true, force: true });
});

describe('Studio SSH tunnel preflight', () => {
  it('returns null when ~/.ssh does not exist or contains no default public key', async () => {
    await expect(findColabSshPublicKey(tempHome)).resolves.toBeNull();

    await fs.mkdir(path.join(tempHome, '.ssh'), { recursive: true });
    await fs.writeFile(path.join(tempHome, '.ssh', 'known_hosts'), '');
    await expect(findColabSshPublicKey(tempHome)).resolves.toBeNull();
  });

  it('falls back to id_ecdsa.pub when only ECDSA public key exists', async () => {
    const sshDir = path.join(tempHome, '.ssh');
    await fs.mkdir(sshDir, { recursive: true });
    const ecdsaPub = path.join(sshDir, 'id_ecdsa.pub');
    await fs.writeFile(ecdsaPub, 'ecdsa-sha2-nistp256 AAAAtest');

    await expect(findColabSshPublicKey(tempHome)).resolves.toBe(ecdsaPub);
  });

  it('prefers id_ed25519.pub over id_ecdsa.pub when both exist', async () => {
    const sshDir = path.join(tempHome, '.ssh');
    await fs.mkdir(sshDir, { recursive: true });
    const ed25519Pub = path.join(sshDir, 'id_ed25519.pub');
    const ecdsaPub = path.join(sshDir, 'id_ecdsa.pub');
    await fs.writeFile(ecdsaPub, 'ecdsa-sha2-nistp256 AAAAtest');
    await fs.writeFile(ed25519Pub, 'ssh-ed25519 AAAAtest');

    await expect(findColabSshPublicKey(tempHome)).resolves.toBe(ed25519Pub);
  });

  it('builds safe ProxyCommand without shell interpolation of sessionName', () => {
    expect(buildSafeColabProxyCommand('/usr/local/bin/colab', 'minimax-h3-9r3b')).toBe(
      "'/usr/local/bin/colab' ssh --proxy-mode -s minimax-h3-9r3b",
    );
    expect(() =>
      buildSafeColabProxyCommand('/usr/local/bin/colab', 'bad;rm -rf /'),
    ).toThrow();
  });

  it('quotes YAML base_path values safely with json.dumps in prepare script', () => {
    const req = studioRuntimePrepareRequestSchema.parse({
      sessionName: 'yaml-check-a100',
      modelId: 'minimax-h3',
      useDriveCache: true,
      driveModelDir: '/content/drive/MyDrive/colab-models/custom_dir-1',
    });
    const script = buildStudioPrepareScript(req, 'A100');
    expect(script).toContain('f"  base_path: {json.dumps(resolved_base)}"');
    expect(script).toContain('SHARED_VIDEO_DRIVE_DIR');
    expect(script).toContain('colab_studio_minimax_h3_image');
    expect(script).toContain('colab_studio_qwen_edit_2511');
    expect(script).not.toContain('local_dir_use_symlinks');
  });

  it('transitions prepare state to error instead of sticking in preparing when CLI is missing', async () => {
    const prevMode = process.env.COLAB_CLI_MODE;
    const prevCli = process.env.COLAB_CLI_PATH;
    const prevDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

    process.env.COLAB_CLI_MODE = 'real';
    process.env.COLAB_CLI_PATH = '/nonexistent/colab-cli-for-test';
    process.env.COLAB_DASHBOARD_DATA_DIR = tempHome;

    try {
      const studioReq = studioRuntimePrepareRequestSchema.parse({
        sessionName: 'studio-missing-cli',
        modelId: 'minimax-h3',
      });
      await expect(startPrepareRuntime(studioReq)).rejects.toThrow();
      const studioSnap = await getRuntimeSnapshot('studio-missing-cli');
      expect(studioSnap.prepareState).toBe('error');
      // Retrying should attempt again and throw rather than returning a stuck preparing state
      await expect(startPrepareRuntime(studioReq)).rejects.toThrow();

      const llmReq = llmRuntimePrepareRequestSchema.parse({
        sessionName: 'llm-missing-cli',
      });
      await expect(startPrepareLlmRuntime(llmReq)).rejects.toThrow();
      const llmSnap = await getLlmRuntimeSnapshot('llm-missing-cli');
      expect(llmSnap.prepareState).toBe('error');
      await expect(startPrepareLlmRuntime(llmReq)).rejects.toThrow();
    } finally {
      cleanupSessionStudioResources('studio-missing-cli');
      cleanupSessionLlmResources('llm-missing-cli');
      process.env.COLAB_CLI_MODE = prevMode;
      process.env.COLAB_CLI_PATH = prevCli;
      process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
    }
  });
});
