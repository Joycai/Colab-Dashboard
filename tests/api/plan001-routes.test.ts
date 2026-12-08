import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getAuthStatus } from '@/app/api/auth/status/route';
import { POST as postAuthLogin } from '@/app/api/auth/login/route';
import { POST as postAuthLogout } from '@/app/api/auth/logout/route';
import { POST as postAuthGcp } from '@/app/api/auth/gcp/route';
import { POST as postBilling } from '@/app/api/billing/route';
import { PATCH as patchCliConfig } from '@/app/api/cli/config/route';
import { GET as getCliStatus } from '@/app/api/cli/status/route';
import { GET as getUsage } from '@/app/api/usage/route';
import { resetMockAdapterState } from '@/server/colab/mock-adapter';

let tempDataDir: string;
const prevMode = process.env.COLAB_CLI_MODE;
const prevDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

function sameOriginRequest(
  url: string,
  init: RequestInit = {},
): Request {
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
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-api-test-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState();
});

afterEach(async () => {
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('Plan 001 API routes (mock mode)', () => {
  it('returns CLI status and rejects invalid customCliPath on PATCH', async () => {
    const res = await getCliStatus();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.mode).toBe('mock');
    expect(body.data.status).toBe('ready');

    const badPatch = await patchCliConfig(
      sameOriginRequest('http://127.0.0.1:3000/api/cli/config', {
        method: 'PATCH',
        body: JSON.stringify({ customCliPath: '/nonexistent/path/colab' }),
      }),
    );
    expect(badPatch.status).toBe(400);
    const badBody = await badPatch.json();
    expect(badBody.ok).toBe(false);
    expect(badBody.error.code).toBe('INVALID_INPUT');
  });

  it('blocks mutating requests with missing or cross-origin Origin headers', async () => {
    const req = new Request('http://127.0.0.1:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://attacker.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ confirm: true }),
    });
    const res = await postAuthLogout(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN_ORIGIN');
  });

  it('requires confirm: true on logout and supports full start/submit login flow', async () => {
    // Reject logout without confirm: true
    const badLogout = await postAuthLogout(
      sameOriginRequest('http://127.0.0.1:3000/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ confirm: false }),
      }),
    );
    expect(badLogout.status).toBe(400);

    // Confirm logout succeeds
    const goodLogout = await postAuthLogout(
      sameOriginRequest('http://127.0.0.1:3000/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
      }),
    );
    expect(goodLogout.status).toBe(200);

    // Auth status is now unauthenticated
    const statusAfterLogout = await (await getAuthStatus()).json();
    expect(statusAfterLogout.data.status).toBe('unauthenticated');

    // Usage returns 401 when unauthenticated
    const usageUnauth = await getUsage();
    expect(usageUnauth.status).toBe(401);

    // Start login returns awaiting_code + authUrl
    const loginStartRes = await postAuthLogin(
      sameOriginRequest('http://127.0.0.1:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ action: 'start' }),
      }),
    );
    expect(loginStartRes.status).toBe(200);
    const loginStartBody = await loginStartRes.json();
    expect(loginStartBody.data.state).toBe('awaiting_code');
    expect(loginStartBody.data.loginId).toBeTruthy();
    expect(loginStartBody.data.authUrl).toContain('accounts.google.com');

    // Submit code completes login
    const loginSubmitRes = await postAuthLogin(
      sameOriginRequest('http://127.0.0.1:3000/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit',
          loginId: loginStartBody.data.loginId,
          code: 'mock-valid-auth-code',
        }),
      }),
    );
    expect(loginSubmitRes.status).toBe(200);
    const loginSubmitBody = await loginSubmitRes.json();
    expect(loginSubmitBody.data.state).toBe('completed');

    // Usage & GCP auth & billing now succeed
    const usageRes = await getUsage();
    expect(usageRes.status).toBe(200);
    const usageBody = await usageRes.json();
    expect(usageBody.data.remainingUnits).toBe(142.5);
    expect(usageBody.data.parseStatus).toBe('ok');

    const gcpRes = await postAuthGcp(
      sameOriginRequest('http://127.0.0.1:3000/api/auth/gcp', {
        method: 'POST',
        body: JSON.stringify({ sessionName: 'dev-t4' }),
      }),
    );
    expect(gcpRes.status).toBe(200);

    const billingRes = await postBilling(
      sameOriginRequest('http://127.0.0.1:3000/api/billing', {
        method: 'POST',
      }),
    );
    expect(billingRes.status).toBe(200);
    const billingBody = await billingRes.json();
    expect(billingBody.data.url).toBe('https://colab.research.google.com/signup');
  });
});
