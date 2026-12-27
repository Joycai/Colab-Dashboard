import 'server-only';

export type DeploymentDomain = 'studio' | 'llm';

export type DeploymentCancelHandler = (
  sessionName: string,
  options?: { closeTunnel?: boolean },
) => void;

interface CoordinatorGlobalStore {
  handlers: Map<DeploymentDomain, DeploymentCancelHandler>;
}

const globalForCoordinator = globalThis as typeof globalThis & {
  __colabDashboardDeploymentCoordinator?: CoordinatorGlobalStore;
};

function getCoordinatorStore(): CoordinatorGlobalStore {
  if (!globalForCoordinator.__colabDashboardDeploymentCoordinator) {
    globalForCoordinator.__colabDashboardDeploymentCoordinator = {
      handlers: new Map(),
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
}
