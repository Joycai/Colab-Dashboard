import 'server-only';
import type {
  AuthGcpResponse,
  AuthLoginResponse,
  AuthStatusResult,
} from '@/lib/schemas/auth';
import type { CliStatusResult } from '@/lib/schemas/cli';
import type {
  AdoptInstanceInput,
  ColabInstance,
  CreateInstanceInput,
} from '@/lib/schemas/instance';
import type { BillingResponse, ComputeUsageResult } from '@/lib/schemas/usage';

export interface ColabCliAdapter {
  getCliStatus(): Promise<CliStatusResult>;
  getAuthStatus(): Promise<AuthStatusResult>;
  startLogin(): Promise<AuthLoginResponse>;
  submitLoginCode(loginId: string, code: string): Promise<AuthLoginResponse>;
  cancelLogin(loginId?: string): Promise<AuthLoginResponse>;
  logout(): Promise<{ message: string }>;
  authSessionGcp(sessionName?: string): Promise<AuthGcpResponse>;
  getUsage(): Promise<ComputeUsageResult>;
  openBilling(): Promise<BillingResponse>;
  listInstances(): Promise<ColabInstance[]>;
  getInstanceStatus(sessionName?: string): Promise<ColabInstance | null>;
  getInstanceUrl(sessionName: string): Promise<string | null>;
  createInstance(input: CreateInstanceInput): Promise<ColabInstance>;
  adoptInstance(input: AdoptInstanceInput): Promise<ColabInstance>;
  stopInstance(sessionName?: string): Promise<void>;
}
