import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SECRET_KEEP_SENTINEL } from '@/lib/schemas/director';
import {
  importBufferToProjectDaily,
  importDownloadToProjectDaily,
  listRecentDownloadMedia,
  parseContinuationOptionsFromText,
  readDirectorLlmConfig,
  readPublicDirectorLlmConfig,
  saveDirectorLlmConfig,
} from '@/server/director/flow-relay';
import { redactSensitiveText } from '@/server/colab/redactor';
import { openProjectDirectory } from '@/server/director/project-store';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});

describe('director flow-relay', () => {
  it('parses fenced JSON continuation options and falls back cleanly on plain text', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        options: [
          {
            id: 'opt_1',
            title: '月光推近',
            transitionType: 'extend',
            storyBeat: '她走向发光的紫晶木匣。',
            cameraAndMotion: '慢推中近景',
            flowVideoPrompt: 'Slow push-in toward the glowing purple pendant.',
            flowVideoPromptZh: '镜头缓慢推向发光紫色吊坠。',
            referenceImagePrompt: 'Close-up of a glowing purple crystal pendant in moonlight.',
            recommendedFlowMode: 'frames_to_video',
            recommendedRefsNote: '尾帧 + 角色定妆照',
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseContinuationOptionsFromText(fenced);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('月光推近');
    expect(parsed[0].recommendedFlowMode).toBe('frames_to_video');

    const fallback = parseContinuationOptionsFromText('Plain text suggestion only.');
    expect(fallback).toHaveLength(1);
    expect(fallback[0].storyBeat).toContain('Plain text suggestion only.');
  });

  it('stores external LLM config with 0600 permissions, masks apiKey, and preserves kept secret', async () => {
    const dataDir = await makeTempDir('flow-llm-data-');

    const saved = await saveDirectorLlmConfig(
      {
        mode: 'openai-compatible',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'gemini-2.5-flash',
        apiKey: 'sk-my-secret-gemini-key-9999',
        supportsVision: true,
      },
      dataDir,
    );
    expect(saved.hasApiKey).toBe(true);
    expect(saved.maskedApiKey).not.toContain('9999');

    const stat = await fs.stat(path.join(dataDir, 'director', 'llm-config.json'));
    expect(stat.mode & 0o777).toBe(0o600);

    await saveDirectorLlmConfig(
      { model: 'gemini-2.5-pro', apiKey: SECRET_KEEP_SENTINEL },
      dataDir,
    );
    const raw = await readDirectorLlmConfig(dataDir);
    expect(raw.model).toBe('gemini-2.5-pro');
    expect(raw.apiKey).toBe('sk-my-secret-gemini-key-9999');

    const pub = await readPublicDirectorLlmConfig(dataDir);
    expect(pub.hasApiKey).toBe(true);
  });

  it('lists and imports valid downloads while rejecting path traversal', async () => {
    const dataDir = await makeTempDir('flow-dl-data-');
    const projDir = await makeTempDir('flow-dl-proj-');
    const dlDir = await makeTempDir('flow-dl-src-');

    await fs.writeFile(path.join(dlDir, 'flow_clip.mp4'), Buffer.from('fake-mp4'));
    await fs.writeFile(path.join(dlDir, 'notes.txt'), Buffer.from('ignore'));

    const list = await listRecentDownloadMedia(10, dlDir);
    expect(list).toHaveLength(1);
    expect(list[0].filename).toBe('flow_clip.mp4');

    const summary = await openProjectDirectory(projDir, dataDir);
    const imported = await importDownloadToProjectDaily(
      summary.id,
      'flow_clip.mp4',
      'sh_001',
      dataDir,
      dlDir,
    );
    expect(imported.relPath).toMatch(/^05_outputs\/dailies\/sh_001_flow_/);

    await expect(
      importDownloadToProjectDaily(summary.id, '../escape.mp4', 'sh_001', dataDir, dlDir),
    ).rejects.toThrow();

    // Reject non-media bytes disguised as .mp4 and accept real PNG magic bytes
    await expect(
      importBufferToProjectDaily(summary.id, Buffer.from('not-a-video'), 'fake.mp4', 'sh_001', dataDir),
    ).rejects.toThrow();

    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const savedPng = await importBufferToProjectDaily(summary.id, pngBuf, 'wrong.mp4', 'sh_001', dataDir);
    expect(savedPng.ext).toBe('.png');
    expect(savedPng.kind).toBe('image');
  });

  it('redacts Gemini API keys and key query params', () => {
    expect(redactSensitiveText('error AIzaSyAbcDef1234567890xyz')).toContain(
      '[REDACTED_GOOGLE_API_KEY]',
    );
    expect(redactSensitiveText('https://example.com/v1?key=secret123&foo=1')).toBe(
      'https://example.com/v1?key=[REDACTED]&foo=1',
    );
  });
});
