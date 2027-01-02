import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  GET as getProjectFile,
} from '@/app/api/director/projects/[projectId]/file/route';
import {
  POST as openProjectPost,
} from '@/app/api/director/projects/route';
import {
  POST as stageAssetPost,
} from '@/app/api/director/projects/[projectId]/stage-asset/route';
import {
  POST as saveDailyPost,
} from '@/app/api/director/projects/[projectId]/save-daily/route';
import {
  GET as listMcpGet,
  POST as createMcpPost,
} from '@/app/api/director/mcp/servers/route';
import {
  GET as getFlowLlmConfig,
  PUT as putFlowLlmConfig,
} from '@/app/api/director/flow/llm-config/route';
import { POST as postFlowContinue } from '@/app/api/director/flow/continue/route';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const tempDirs: string[] = [];
const originalDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sameOriginReq(url: string, init: RequestInit = {}): Request {
  return new Request(url, {
    ...init,
    headers: {
      Origin: 'http://127.0.0.1:3000',
      Host: '127.0.0.1:3000',
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

describe('director API routes', () => {
  let dataDir: string;
  let projectRoot: string;

  beforeEach(async () => {
    dataDir = await makeTempDir('director-api-data-');
    projectRoot = await makeTempDir('director-api-proj-');
    process.env.COLAB_DASHBOARD_DATA_DIR = dataDir;

    await fs.mkdir(path.join(projectRoot, '02_references/characters/c1/refs'), {
      recursive: true,
    });
    await fs.writeFile(
      path.join(projectRoot, '02_references/characters/c1/refs/test.png'),
      PNG_1X1,
    );
  });

  afterEach(async () => {
    process.env.COLAB_DASHBOARD_DATA_DIR = originalDataDir;
    await Promise.all(
      tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
    );
  });

  it('rejects cross-origin POST requests with 403', async () => {
    const req = new Request('http://127.0.0.1:3000/api/director/projects', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        Host: '127.0.0.1:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ rootPath: projectRoot }),
    });
    const res = await openProjectPost(req);
    expect(res.status).toBe(403);
  });

  it('opens project, serves range file, stages asset, and saves daily', async () => {
    const openRes = await openProjectPost(
      sameOriginReq('http://127.0.0.1:3000/api/director/projects', {
        method: 'POST',
        body: JSON.stringify({ rootPath: projectRoot }),
      }),
    );
    expect(openRes.status).toBe(200);
    const openBody = await openRes.json();
    const projectId = openBody.data.summary.id as string;

    // Range fetch
    const fileRes = await getProjectFile(
      new Request(
        `http://127.0.0.1:3000/api/director/projects/${projectId}/file?rel=${encodeURIComponent('02_references/characters/c1/refs/test.png')}`,
        { headers: { Range: 'bytes=0-3' } },
      ),
      { params: Promise.resolve({ projectId }) },
    );
    expect(fileRes.status).toBe(206);
    expect(fileRes.headers.get('Content-Range')).toMatch(/^bytes 0-3\//);

    // Stage project file into studio inputs
    const stageRes = await stageAssetPost(
      sameOriginReq(`http://127.0.0.1:3000/api/director/projects/${projectId}/stage-asset`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'project_file',
          relPath: '02_references/characters/c1/refs/test.png',
        }),
      }),
      { params: Promise.resolve({ projectId }) },
    );
    expect(stageRes.status).toBe(201);
    const stageBody = await stageRes.json();
    const assetId = stageBody.data.asset.id as string;

    // Copy asset back to 05_outputs/dailies
    const dailyRes = await saveDailyPost(
      sameOriginReq(`http://127.0.0.1:3000/api/director/projects/${projectId}/save-daily`, {
        method: 'POST',
        body: JSON.stringify({ assetId, shotId: 'sh_001' }),
      }),
      { params: Promise.resolve({ projectId }) },
    );
    expect(dailyRes.status).toBe(201);
    const dailyBody = await dailyRes.json();
    expect(dailyBody.data.relPath).toMatch(/^05_outputs\/dailies\/sh_001_/);

    // Reject saving previs snapshot into formal 02_references/
    const badSnapRes = await stageAssetPost(
      sameOriginReq(`http://127.0.0.1:3000/api/director/projects/${projectId}/stage-asset`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'previs_snapshot',
          dataUrl: `data:image/png;base64,${PNG_1X1.toString('base64')}`,
          filename: 'pollute.png',
          saveToProjectSubdir: '02_references/characters/c1',
        }),
      }),
      { params: Promise.resolve({ projectId }) },
    );
    expect(badSnapRes.status).toBe(400);

    // Allow saving previs snapshot into 03_previs_3d/shots/.../renders
    const okSnapRes = await stageAssetPost(
      sameOriginReq(`http://127.0.0.1:3000/api/director/projects/${projectId}/stage-asset`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'previs_snapshot',
          dataUrl: `data:image/png;base64,${PNG_1X1.toString('base64')}`,
          filename: 'ok_snap.png',
          saveToProjectSubdir: '03_previs_3d/shots/sh_001/renders',
        }),
      }),
      { params: Promise.resolve({ projectId }) },
    );
    expect(okSnapRes.status).toBe(201);
    const okSnapBody = await okSnapRes.json();
    expect(okSnapBody.data.savedProjectRelPath).toBe(
      '03_previs_3d/shots/sh_001/renders/ok_snap.png',
    );
  });

  it('creates and lists masked MCP servers', async () => {
    const createRes = await createMcpPost(
      sameOriginReq('http://127.0.0.1:3000/api/director/mcp/servers', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Test Image MCP',
          transport: 'streamable-http',
          url: 'https://example.com/mcp',
          headers: { 'X-Api-Key': 'secret-key-987654321' },
        }),
      }),
    );
    expect(createRes.status).toBe(201);

    const listRes = await listMcpGet();
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].headerKeys[0].maskedValue).not.toContain('987654321');
  });

  it('guards Flow relay mutation routes and masks external LLM API key', async () => {
    const crossOriginPut = new Request(
      'http://127.0.0.1:3000/api/director/flow/llm-config',
      {
        method: 'PUT',
        headers: {
          Origin: 'https://evil.example',
          Host: '127.0.0.1:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: 'gemini-2.5-flash' }),
      },
    );
    expect((await putFlowLlmConfig(crossOriginPut)).status).toBe(403);

    const crossOriginContinue = new Request(
      'http://127.0.0.1:3000/api/director/flow/continue',
      {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          Host: '127.0.0.1:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ projectId: '0123456789abcdef', clipSummary: 'hi' }),
      },
    );
    expect((await postFlowContinue(crossOriginContinue)).status).toBe(403);

    const putRes = await putFlowLlmConfig(
      sameOriginReq('http://127.0.0.1:3000/api/director/flow/llm-config', {
        method: 'PUT',
        body: JSON.stringify({
          mode: 'openai-compatible',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          model: 'gemini-2.5-flash',
          apiKey: 'AIzaSyTestSecretKey123456',
          supportsVision: true,
        }),
      }),
    );
    expect(putRes.status).toBe(200);

    const getRes = await getFlowLlmConfig();
    const getBody = await getRes.json();
    expect(getBody.data.hasApiKey).toBe(true);
    expect(getBody.data.maskedApiKey).not.toContain('123456');
  });

  it('returns NOT_FOUND error code for missing project files', async () => {
    const openRes = await openProjectPost(
      sameOriginReq('http://127.0.0.1:3000/api/director/projects', {
        method: 'POST',
        body: JSON.stringify({ rootPath: projectRoot }),
      }),
    );
    const openBody = (await openRes.json()) as { data: { summary: { id: string } } };
    const missingRes = await getProjectFile(
      new Request(
        `http://127.0.0.1:3000/api/director/projects/${openBody.data.summary.id}/file?rel=02_references/characters/c1/refs/missing.png`,
      ),
      { params: Promise.resolve({ projectId: openBody.data.summary.id }) },
    );
    expect(missingRes.status).toBe(404);
    const missingBody = (await missingRes.json()) as { error: { code: string } };
    expect(missingBody.error.code).toBe('NOT_FOUND');
  });
});
