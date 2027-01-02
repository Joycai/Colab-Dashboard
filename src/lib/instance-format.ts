import type { AcceleratorType } from '@/lib/schemas/common';
import type { ColabInstance } from '@/lib/schemas/instance';

/**
 * Formats an instance or preset hardware spec for compact display across views.
 */
export function formatHardwareLabel(item: {
  acceleratorType: AcceleratorType;
  acceleratorModel: string | null;
}): string {
  if (item.acceleratorType === 'cpu') return 'CPU';
  return `${item.acceleratorType.toUpperCase()} · ${item.acceleratorModel ?? ''}`;
}

/**
 * Canonical count of active (non-failed) Colab instances shared by Sidebar,
 * Topbar, and Dashboard Overview so badges never contradict each other.
 */
export function countActiveInstances(
  instances: readonly Pick<ColabInstance, 'status'>[],
): number {
  return instances.filter((item) => item.status !== 'failed').length;
}
