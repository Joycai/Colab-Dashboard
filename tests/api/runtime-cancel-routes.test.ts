import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DELETE as cancelLlmPrepare } from '@/app/api/llm/runtime/prepare/route';
import { DELETE as cancelStudioPrepare } from '@/app/api/studio/runtime/prepare/route';

const originalCliMode = process.env.COLAB_CLI_MODE;

function makeReq(url: string, body: unknown, origin = 'http://127.0.0.1:3000'): Request {
  return new Request(url, {
    method: 'DELETE',
    headers: {
      Origin: origin,
      Host: '127.0.0.1:3000',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('runtime prepare DELETE cancel routes', () => {
  beforeEach(() => {
    process.env.COLAB_CLI_MODE = 'mock';
  });

  afterEach(() => {
    process.env.COLAB_CLI_MODE = originalCliMode;
  });

  it('rejects cross-origin DELETE requests with 403', async () => {
    const llmRes = await cancelLlmPrepare(
      makeReq('http://127.0.0.1:3000/api/llm/runtime/prepare', { sessionName: 's1' }, 'https://evil.example'),
    );
    expect(llmRes.status).toBe(403);

    const studioRes = await cancelStudioPrepare(
      makeReq('http://127.0.0.1:3000/api/studio/runtime/prepare', { sessionName: 's1' }, 'https://evil.example'),
    );
    expect(studioRes.status).toBe(403);
  });

  it('cancels LLM and Studio prepares on same-origin DELETE', async () => {
    const llmRes = await cancelLlmPrepare(
      makeReq('http://127.0.0.1:3000/api/llm/runtime/prepare', { sessionName: 'cancel-llm-s1' }),
    );
    expect(llmRes.status).toBe(200);
    const llmBody = await llmRes.json();
    expect(llmBody.data.prepareState).toBe('idle');

    const studioRes = await cancelStudioPrepare(
      makeReq('http://127.0.0.1:3000/api/studio/runtime/prepare', { sessionName: 'cancel-studio-s1' }),
    );
    expect(studioRes.status).toBe(200);
    const studioBody = await studioRes.json();
    expect(studioBody.data.prepareState).toBe('idle');
  });
});
