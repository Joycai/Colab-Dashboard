import 'server-only';
import net from 'node:net';
import { ColabAdapterError } from '@/server/colab/errors';

export {
  assertLoopbackHttpUrl,
  type LoopbackUrlOptions,
} from '@/server/http/url-guard';

/**
 * Checks whether a TCP listener is currently accepting connections on 127.0.0.1.
 */
export async function isTcpPortOpen(
  port: number,
  timeoutMs = 800,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function tryBindLoopbackPort(port: number): Promise<number | null> {
  return new Promise<number | null>((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => resolve(null));
        return;
      }
      const boundPort = addr.port;
      server.close((err) => {
        resolve(err ? null : boundPort);
      });
    });
  });
}

/**
 * Allocates an ephemeral loopback port, or tries `preferredPort` first and falls
 * back to an ephemeral port if unavailable.
 */
export async function allocateLoopbackPort(
  preferredPort?: number,
): Promise<{ port: number; portFallback: boolean }> {
  if (preferredPort !== undefined && preferredPort > 0) {
    const preferred = await tryBindLoopbackPort(preferredPort);
    if (preferred !== null) {
      return { port: preferred, portFallback: false };
    }
  }
  const fallback = await tryBindLoopbackPort(0);
  if (fallback === null) {
    throw new ColabAdapterError('CLI_EXEC_ERROR', '无法分配本地回环转发端口');
  }
  return {
    port: fallback,
    portFallback: preferredPort !== undefined && preferredPort > 0,
  };
}
