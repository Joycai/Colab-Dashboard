import { getServerEnv } from '@/server/config/env';
import { okJson } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const envCfg = getServerEnv();
  return okJson({
    status: 'ok' as const,
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    mode: envCfg.cliMode,
    appMode: envCfg.appMode,
  });
}
