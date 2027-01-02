import 'server-only';

export type DeploymentDomain = 'studio' | 'llm';

export type DeploymentCancelHandler = (
  sessionName: string,
  options?: { closeTunnel?: boolean },
) => void;

interface CoordinatorGlobalStore {
  handlers: Map<DeploymentDomain, DeploymentCancelHandler>;
  tunnelClosers: Map<DeploymentDomain, (sessionName: string) => void>;
}

const globalForCoordinator = globalThis as typeof globalThis & {
  __colabDashboardDeploymentCoordinator?: CoordinatorGlobalStore;
};

function getCoordinatorStore(): CoordinatorGlobalStore {
  if (!globalForCoordinator.__colabDashboardDeploymentCoordinator) {
    globalForCoordinator.__colabDashboardDeploymentCoordinator = {
      handlers: new Map(),
      tunnelClosers: new Map(),
    };
  }
  return globalForCoordinator.__colabDashboardDeploymentCoordinator;
}

export function registerDeploymentCancelHandler(
  domain: DeploymentDomain,
  handler: DeploymentCancelHandler,
): void {
  getCoordinatorStore().handlers.set(domain, handler);
}

/**
 * Registers a domain tunnel closer directly when a tunnel is opened, ensuring
 * cross-domain cancellation always tears down active tunnels even if the
 * domain's full orchestrator module was never loaded.
 */
export function registerDomainTunnelCloser(
  domain: DeploymentDomain,
  closer: (sessionName: string) => void,
): void {
  getCoordinatorStore().tunnelClosers.set(domain, closer);
}

/**
 * Cancels any in-progress or active deployment from OTHER domains on the same
 * Colab session (e.g. switching from Studio/ComfyUI to LLM/llama-server or back).
 */
export function cancelOtherDeploymentsForSession(
  activeDomain: DeploymentDomain,
  sessionName: string,
): void {
  const store = getCoordinatorStore();
  for (const [domain, handler] of store.handlers.entries()) {
    if (domain === activeDomain) continue;
    try {
      handler(sessionName, { closeTunnel: true });
    } catch {
      // ignore cross-domain cleanup error so new deployment can proceed
    }
  }
  for (const [domain, closer] of store.tunnelClosers.entries()) {
    if (domain === activeDomain) continue;
    try {
      closer(sessionName);
    } catch {
      // ignore cross-domain tunnel cleanup error
    }
  }
}
