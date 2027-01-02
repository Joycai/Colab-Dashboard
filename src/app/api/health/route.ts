import { getServerEnv } from '@/server/config/env';
import { okJson } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const envCfg = getServerEnv();
  const response = okJson({
    status: 'ok' as const,
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    mode: envCfg.cliMode,
    appMode: envCfg.appMode,
  });

  response.headers.set('Cache-Control', 'no-store');
  const instanceToken = process.env.COLAB_DESKTOP_INSTANCE_TOKEN?.trim();
  if (instanceToken) {
    response.headers.set('X-Colab-Instance-Token', instanceToken);
  }

  return response;
}
