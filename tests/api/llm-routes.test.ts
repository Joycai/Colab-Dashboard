import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DELETE as deleteInstance } from '@/app/api/instances/[name]/route';
import { POST as postInstances } from '@/app/api/instances/route';
import { POST as postLlmChat } from '@/app/api/llm/chat/route';
import { POST as postLlmPrepare } from '@/app/api/llm/runtime/prepare/route';
import { GET as getLlmRuntime } from '@/app/api/llm/runtime/route';
import { POST as postLlmTunnel } from '@/app/api/llm/tunnel/route';
import { DEFAULT_HF_GGUF_LLM_DEPLOYMENT } from '@/lib/schemas/deployment';
import { resetMockAdapterState } from '@/server/colab/mock-adapter';
import { cleanupSessionLlmResources } from '@/server/llm/runtime-orchestrator';

let tempDataDir: string;
const prevMode = process.env.COLAB_CLI_MODE;
const prevDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

function sameOriginRequest(url: string, init: RequestInit = {}): Request {
  return new Request(url, {
    ...init,
    headers: {
      host: '127.0.0.1:3000',
      origin: 'http://127.0.0.1:3000',
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

beforeEach(async () => {
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-llm-api-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState();
  cleanupSessionLlmResources('llm-mock-a100');
});

afterEach(async () => {
  cleanupSessionLlmResources('llm-mock-a100');
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('LLM API gateway routes (mock mode)', () => {
  it('enforces same-origin and Zod input validation', async () => {
    const crossOriginPrepare = await postLlmPrepare(
      new Request('http://127.0.0.1:3000/api/llm/runtime/prepare', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
        }),
      }),
    );
    expect(crossOriginPrepare.status).toBe(403);

    const invalidRepoPrepare = await postLlmPrepare(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/runtime/prepare', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          config: {
            ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
            hfRepoId: 'not-a-valid-repo-without-slash',
          },
        }),
      }),
    );
    expect(invalidRepoPrepare.status).toBe(400);

    const badSessionQuery = await getLlmRuntime(
      new Request('http://127.0.0.1:3000/api/llm/runtime?sessionName=bad;rm'),
    );
    expect(badSessionQuery.status).toBe(400);
  });

  it('orchestrates prepare -> ready -> tunnel -> chat -> disconnect -> instance delete cleanup', async () => {
    // 1. Launch mock A100 instance
    const launchRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-hf-gguf-llm-deploy',
          sessionName: 'llm-mock-a100',
        }),
      }),
    );
    expect(launchRes.status).toBe(201);

    // 2. Prepare LLM runtime with ephemeral API key enabled
    const prepRes = await postLlmPrepare(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/runtime/prepare', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          gpuModel: 'A100',
          useDriveCache: true,
          config: {
            ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
            requireApiKey: true,
            localPort: 18080,
          },
        }),
      }),
    );
    expect(prepRes.status).toBe(200);
    const prepBody = await prepRes.json();
    expect(prepBody.data.apiKeyRequired).toBe(true);
    expect(prepBody.data.apiKey).toMatch(/^sk-colab-/);

    // 3. Connect tunnel directly (ready immediately in mock mode)
    const tunnelRes = await postLlmTunnel(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/tunnel', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          action: 'connect',
          remotePort: 8080,
          localPort: 18080,
        }),
      }),
    );
    expect(tunnelRes.status).toBe(200);
    const tunnelBody = await tunnelRes.json();
    expect(tunnelBody.data.serverReady).toBe(true);
    expect(tunnelBody.data.baseUrl).toBe('http://127.0.0.1:18080/v1');

    // 4. Smoke test OpenAI chat completion
    const chatRes = await postLlmChat(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/chat', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          prompt: 'Hello Qwen4',
        }),
      }),
    );
    expect(chatRes.status).toBe(200);
    const chatBody = await chatRes.json();
    expect(chatBody.data.model).toBe('qwen4-35b-a3b-uncensored');
    expect(chatBody.data.content).toContain('http://127.0.0.1:18080/v1');

    // 5. Disconnect tunnel and verify chat fails cleanly
    const disconnectRes = await postLlmTunnel(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/tunnel', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          action: 'disconnect',
        }),
      }),
    );
    expect(disconnectRes.status).toBe(200);
    expect((await disconnectRes.json()).data.serverReady).toBe(false);

    const chatAfterDisconnect = await postLlmChat(
      sameOriginRequest('http://127.0.0.1:3000/api/llm/chat', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'llm-mock-a100',
          prompt: 'Hello again',
        }),
      }),
    );
    expect(chatAfterDisconnect.status).toBe(400);

    // 6. Deleting instance cleans up LLM prepare/tunnel state
    const delRes = await deleteInstance(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/llm-mock-a100', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true }),
      }),
      { params: Promise.resolve({ name: 'llm-mock-a100' }) },
    );
    expect(delRes.status).toBe(200);

    const snapshotAfterDelete = await getLlmRuntime(
      new Request(
        'http://127.0.0.1:3000/api/llm/runtime?sessionName=llm-mock-a100',
      ),
    );
    expect(snapshotAfterDelete.status).toBe(200);
    const snapJson = await snapshotAfterDelete.json();
    expect(snapJson.data.prepareState).toBe('idle');
    expect(snapJson.data.tunnel).toBeNull();
  });
});
