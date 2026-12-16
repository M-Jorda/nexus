import { localDayKey } from './format';
import { L } from '../i18n';
import { formatDate } from '../i18n/format';

export { localDayKey };
// Epic 25 — "le jour du Vide": the phone's local day key.

// "1er octobre" — when the first retreat will come.
export function nextRetreatLabel(now = new Date()): string {
  const first = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return L().cap.pause.firstOfMonth(formatDate(first, { month: 'long' }));
}
