import 'server-only';
import { getServerEnv } from '@/server/config/env';
import { MockColabCliAdapter } from './mock-adapter';
import { type ColabCliAdapter, RealColabCliAdapter } from './real-adapter';

export type { ColabCliAdapter };

const realAdapter = new RealColabCliAdapter();
const mockAdapter = new MockColabCliAdapter();

export function getColabAdapter(): ColabCliAdapter {
  const { cliMode } = getServerEnv();
  return cliMode === 'mock' ? mockAdapter : realAdapter;
}
