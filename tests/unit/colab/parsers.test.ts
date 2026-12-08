import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractOAuthUrl,
  isExpiredAuthOutput,
  isUnauthenticatedOutput,
  parseHelpCommands,
  parseSessionLines,
  parseUsageOutput,
  parseVersionOutput,
  parseWhoamiOutput,
} from '@/server/colab/parsers';

const FIXTURES_DIR = path.resolve(process.cwd(), 'tests/fixtures/colab-cli');

async function readFixture(name: string): Promise<string> {
  return fs.readFile(path.join(FIXTURES_DIR, name), 'utf8');
}

describe('colab CLI parsers (v0.8.1 fixtures)', () => {
  it('parses colab version output', async () => {
    const raw = await readFixture('version.txt');
    expect(parseVersionOutput(raw)).toBe('0.8.1');
  });

  it('parses Rich box-drawn commands from colab --help', async () => {
    const raw = await readFixture('help.txt');
    const commands = parseHelpCommands(raw);
    expect(commands).toContain('usage');
    expect(commands).toContain('sessions');
    expect(commands).toContain('status');
    expect(commands).toContain('new');
    expect(commands).toContain('stop');
    expect(commands).toContain('logout');
    expect(commands).toContain('pay');
    expect(commands).toContain('version');
    expect(commands.length).toBe(26);
  });

  it('parses authenticated whoami output', async () => {
    const raw = await readFixture('whoami-authenticated.txt');
    const res = parseWhoamiOutput(raw, '2026-12-07T00:00:00.000Z');
    expect(res.status).toBe('authenticated');
    expect(res.accountHint).toBe('demo.user@example.com');
    expect(res.authProvider).toBe('oauth2');
    expect(res.expiresIn).toBe('59m');
  });

  it('detects unauthenticated whoami output and extracts OAuth URL', async () => {
    const raw = await readFixture('whoami-unauthenticated.txt');
    expect(isUnauthenticatedOutput(raw)).toBe(true);
    const url = extractOAuthUrl(raw);
    expect(url).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/auth\?/);
  });

  it('detects expired token errors', () => {
    expect(
      isExpiredAuthOutput(
        '[colab] whoami: tokeninfo returned HTTP 400: {"error":"invalid_token"}',
      ),
    ).toBe(true);
    expect(isExpiredAuthOutput('Failed to refresh credentials: invalid_grant')).toBe(
      true,
    );
  });

  it('parses colab usage ok output', async () => {
    const raw = await readFixture('usage-ok.txt');
    const usage = parseUsageOutput(raw, '2026-12-07T00:00:00.000Z');
    expect(usage.parseStatus).toBe('ok');
    expect(usage.remainingUnits).toBe(100);
    expect(usage.burnRatePerHour).toBe(1.96);
    expect(usage.activeAssignments).toBe(1);
  });

  it('detects unauthenticated usage output', async () => {
    const raw = await readFixture('usage-unauthenticated.txt');
    expect(isUnauthenticatedOutput(raw)).toBe(true);
  });

  it('falls back to degraded parseStatus with redacted rawSummary when usage format is unrecognized', async () => {
    const raw = await readFixture('usage-degraded.txt');
    const usage = parseUsageOutput(raw, '2026-12-07T00:00:00.000Z');
    expect(usage.parseStatus).toBe('degraded');
    expect(usage.remainingUnits).toBeNull();
    expect(usage.planLabel).toBe('Pro+');
    expect(usage.rawSummary).not.toContain('ya29.sampleSensitiveTokenThatMustBeRedacted');
    expect(usage.rawSummary).toContain('[REDACTED]');
  });

  it('parses active and empty sessions/status outputs', async () => {
    const sessionsActive = await readFixture('sessions-active.txt');
    const sessions = parseSessionLines(sessionsActive);
    expect(sessions).toHaveLength(4);
    expect(sessions[0]).toMatchObject({
      sessionName: 'dev-t4',
      acceleratorType: 'gpu',
      acceleratorModel: 'T4',
      highMem: false,
      machineShape: 'Standard',
    });
    expect(sessions[1]).toMatchObject({
      sessionName: 'train-a100',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      machineShape: 'High-RAM',
    });
    expect(sessions[2]).toMatchObject({
      sessionName: 'cpu-box',
      acceleratorType: 'cpu',
      acceleratorModel: null,
    });
    expect(sessions[3]).toMatchObject({
      sessionName: 'tpu-v5',
      acceleratorType: 'tpu',
      acceleratorModel: 'V5E1',
    });

    const statusActive = await readFixture('status-active.txt');
    const statuses = parseSessionLines(statusActive);
    expect(statuses).toHaveLength(2);
    expect(statuses[0].status).toBe('idle');
    expect(statuses[0].lastExecution).toContain('train.py');
    expect(statuses[1].status).toBe('busy');

    expect(parseSessionLines(await readFixture('sessions-empty.txt'))).toEqual([]);
    expect(parseSessionLines(await readFixture('status-empty.txt'))).toEqual([]);
  });
});
