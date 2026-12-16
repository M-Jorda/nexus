import type { ApplicationStatus } from '@nexus/types';
import { L } from '../i18n';
import { formatDate } from '../i18n/format';
import { liveLabels } from '../i18n/labels';

// Epic 18 (FR-37) — labels for job applications.
export const STATUS_LABEL = liveLabels<ApplicationStatus>(
  ['applied', 'interview', 'offer', 'rejected'],
  (status) => L().cap.applications.status[status],
);

export const STATUS_OPTIONS = (['applied', 'interview', 'offer', 'rejected'] as const).map((value) => ({
  value,
  get label(): string {
    return STATUS_LABEL[value];
  },
}));

export function shortDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return formatDate(new Date(y, m - 1, d), { weekday: 'short', day: 'numeric', month: 'short' });
}
