import 'server-only';
import type { AuthStatusResult } from '@/lib/schemas/auth';
import type { AcceleratorType } from '@/lib/schemas/common';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { ComputeUsageResult } from '@/lib/schemas/usage';
import { redactSensitiveText, stripAnsi } from './redactor';

export function parseVersionOutput(stdout: string): string | null {
  const clean = stripAnsi(stdout).trim();
  if (!clean) {
    return null;
  }

  const versionMatch = clean.match(/Version:\s*([^\s]+)/i);
  if (versionMatch?.[1]) {
    return versionMatch[1].trim();
  }

  const semverMatch = clean.match(/\b(\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.]+)?)\b/);
  return semverMatch?.[1] ?? null;
}

export function parseHelpCommands(stdout: string): string[] {
  const clean = stripAnsi(stdout);
  const lines = clean.split(/\r?\n/);
  const commands = new Set<string>();

  let inCommandsSection = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (
      (/Commands/i.test(line) && /^[╭┌─]/.test(line)) ||
      /^Commands\s*:?$/i.test(line)
    ) {
      inCommandsSection = true;
      continue;
    }

    if (
      inCommandsSection &&
      (/^[╰└]/.test(line) || /^(?:Options|Arguments)\s*:?$/i.test(line))
    ) {
      inCommandsSection = false;
      continue;
    }

    if (!inCommandsSection) {
      continue;
    }

    // Rich table line: │ download   Download a file... │
    const boxMatch = line.match(/^│\s*([a-zA-Z0-9][a-zA-Z0-9_-]*)\s{2,}.*│$/);
    if (boxMatch?.[1]) {
      commands.add(boxMatch[1]);
      continue;
    }

    // Plain Typer/Click fallback line: "  usage   Show account..."
    const plainMatch = rawLine.match(/^\s{2,}([a-zA-Z0-9][a-zA-Z0-9_-]*)\s{2,}\S+/);
    if (plainMatch?.[1]) {
      commands.add(plainMatch[1]);
    }
  }

  return Array.from(commands).sort();
}

export function extractOAuthUrl(text: string): string | null {
  const clean = stripAnsi(text);
  const match = clean.match(/https:\/\/accounts\.google\.com\/o\/oauth2\/auth\?[^\s]+/);
  return match?.[0] ?? null;
}

export function isUnauthenticatedOutput(combined: string): boolean {
  const clean = stripAnsi(combined);
  return (
    /To authorize colab-cli,\s*visit this URL/i.test(clean) ||
    /Enter the authorization code:/i.test(clean) ||
    /No valid default credentials found/i.test(clean) ||
    /EOF when reading a line/i.test(clean)
  );
}

export function isExpiredAuthOutput(combined: string): boolean {
  const clean = stripAnsi(combined);
  return (
    /tokeninfo returned HTTP 40[013]/i.test(clean) ||
    /invalid_token/i.test(clean) ||
    /invalid_grant/i.test(clean) ||
    /Token has been expired or revoked/i.test(clean) ||
    /failed to refresh credentials/i.test(clean) ||
    /HTTP\s*401\b/i.test(clean)
  );
}

export function parseWhoamiOutput(
  stdout: string,
  checkedAt: string,
): AuthStatusResult {
  const clean = stripAnsi(stdout);
  const providerMatch = clean.match(/^Auth provider:\s*(.+)$/im);
  const emailMatch = clean.match(/^Email:\s*(.+)$/im);
  const expiresMatch = clean.match(/^Expires in:\s*(.+)$/im);

  const rawEmail = emailMatch?.[1]?.trim() ?? null;
  const accountHint =
    rawEmail && !rawEmail.startsWith('<unavailable') ? rawEmail : null;

  return {
    status: 'authenticated',
    accountHint,
    authProvider: providerMatch?.[1]?.trim() ?? null,
    expiresIn: expiresMatch?.[1]?.trim() ?? null,
    checkedAt,
    message: accountHint
      ? `已登录账号：${accountHint}`
      : '已完成 Colab CLI OAuth 认证',
  };
}

export function parseUsageOutput(
  stdout: string,
  checkedAt: string,
): ComputeUsageResult {
  const clean = stripAnsi(stdout).trim();
  const redactedSummary = redactSensitiveText(clean);

  const balanceMatch = clean.match(
    /Current balance:\s*([-+]?\d+(?:\.\d+)?)\s*compute units/i,
  );
  const rateMatch = clean.match(
    /Usage rate:\s*([-+]?\d+(?:\.\d+)?)\s*\/\s*hr/i,
  );
  const assignmentsMatch = clean.match(/Active assignments:\s*(\d+)/i);
  const planMatch = clean.match(/(?:Plan|Tier|Subscription):\s*(.+)$/im);

  const remainingUnits = balanceMatch?.[1]
    ? Number.parseFloat(balanceMatch[1])
    : null;
  const burnRatePerHour = rateMatch?.[1] ? Number.parseFloat(rateMatch[1]) : null;
  const activeAssignments = assignmentsMatch?.[1]
    ? Number.parseInt(assignmentsMatch[1], 10)
    : null;

  const parseStatus =
    remainingUnits !== null && Number.isFinite(remainingUnits)
      ? 'ok'
      : 'degraded';

  return {
    remainingUnits:
      remainingUnits !== null && Number.isFinite(remainingUnits)
        ? remainingUnits
        : null,
    burnRatePerHour:
      burnRatePerHour !== null && Number.isFinite(burnRatePerHour)
        ? burnRatePerHour
        : null,
    activeAssignments:
      activeAssignments !== null && Number.isFinite(activeAssignments)
        ? activeAssignments
        : null,
    planLabel: planMatch?.[1] ? redactSensitiveText(planMatch[1].trim()) : null,
    parseStatus,
    rawSummary: redactedSummary,
    checkedAt,
  };
}

function resolveAccelerator(
  hardwareRaw: string,
  variantRaw: string | null,
): { acceleratorType: AcceleratorType; acceleratorModel: string | null } {
  const upperHw = hardwareRaw.trim().toUpperCase();
  const upperVariant = variantRaw?.trim().toUpperCase() ?? '';

  if (upperHw === 'CPU' || upperHw === 'NONE') {
    return { acceleratorType: 'cpu', acceleratorModel: null };
  }

  if (upperVariant === 'TPU' || /^V\d+E\d+$/.test(upperHw)) {
    return { acceleratorType: 'tpu', acceleratorModel: upperHw };
  }

  return { acceleratorType: 'gpu', acceleratorModel: upperHw };
}

function normalizeInstanceStatus(
  rawStatus: string | undefined,
): ColabInstance['status'] {
  if (!rawStatus) {
    return 'running';
  }
  const upper = rawStatus.trim().toUpperCase();
  if (upper === 'IDLE') return 'idle';
  if (upper.startsWith('BUSY')) return 'busy';
  if (upper.includes('PROVISION')) return 'provisioning';
  if (upper.includes('STOP')) return 'stopping';
  if (upper.includes('RUN')) return 'running';
  return 'unknown';
}

/**
 * Parses lines from `colab sessions` and `colab status`:
 * `[name] endpoint | Hardware: X | Shape: Y | Variant: Z[ | Status: W]`
 * plus optional `  Last Execution: <details>` on the following line.
 */
export interface SessionParseResult {
  instances: ColabInstance[];
  parseStatus: 'ok' | 'degraded';
  unmatchedLines: string[];
  rawSummary: string;
}

/**
 * Parses lines from `colab sessions` and `colab status` while tracking
 * unrecognized non-empty lines so callers can surface `PARSE_DEGRADED`
 * instead of silently reporting zero running instances.
 */
export function parseSessionLinesWithDiagnostics(
  stdout: string,
): SessionParseResult {
  const clean = stripAnsi(stdout);
  const lines = clean.split(/\r?\n/);
  const instances: ColabInstance[] = [];
  const unmatchedLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      continue;
    }

    if (
      /\[colab\]\s+No active sessions/i.test(line) ||
      /No active sessions/i.test(line)
    ) {
      continue;
    }

    const lastExecMatch = line.match(/^\s+Last Execution:\s*(.+)$/i);
    if (lastExecMatch?.[1] && instances.length > 0) {
      const prev = instances[instances.length - 1];
      prev.lastExecution = redactSensitiveText(lastExecMatch[1].trim());
      prev.rawDetails = `${prev.rawDetails ?? ''}\n${redactSensitiveText(line)}`.trim();
      continue;
    }

    const lineMatch = line.match(
      /^\[([^\]]+)\]\s+(\S+)\s+\|\s+Hardware:\s*([^|]+)\s+\|\s+Shape:\s*([^|]+)\s+\|\s+Variant:\s*([^|]+?)(?:\s+\|\s+Status:\s*(.+))?$/i,
    );

    if (!lineMatch) {
      unmatchedLines.push(redactSensitiveText(line));
      continue;
    }

    const [, sessionName, endpoint, hardwareRaw, shapeRaw, variantRaw, statusRaw] =
      lineMatch;
    const machineShape = shapeRaw.trim();
    const variant = variantRaw.trim();
    const { acceleratorType, acceleratorModel } = resolveAccelerator(
      hardwareRaw,
      variant,
    );

    instances.push({
      sessionName: sessionName.trim(),
      endpoint: endpoint.trim(),
      status: normalizeInstanceStatus(statusRaw),
      acceleratorType,
      acceleratorModel,
      highMem: /high-ram|high_ram|highmem/i.test(machineShape),
      machineShape,
      variant,
      rawDetails: redactSensitiveText(line),
    });
  }

  return {
    instances,
    parseStatus:
      instances.length === 0 && unmatchedLines.length > 0 ? 'degraded' : 'ok',
    unmatchedLines,
    rawSummary: redactSensitiveText(clean).slice(0, 1000),
  };
}

export function parseSessionLines(stdout: string): ColabInstance[] {
  return parseSessionLinesWithDiagnostics(stdout).instances;
}
