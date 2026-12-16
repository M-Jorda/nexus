import type { WatchSession, WatchSessionKind } from '@nexus/types';
import type { IconName } from '../components/ui/Icon';
import { L } from '../i18n';
import { formatDate, formatNumber } from '../i18n/format';
import { liveLabels } from '../i18n/labels';

// Mel, 2026-09-30 — the outings (the watch's own workouts), in words.
export const OUTING_LABEL = liveLabels<WatchSessionKind>(
  ['walk', 'run', 'bike', 'hike', 'swim', 'other'],
  (kind) => L().sport.outing.kinds[kind],
);

export const OUTING_ICON: Record<WatchSessionKind, IconName> = {
  walk: 'footprints',
  run: 'footprints',
  bike: 'bike',
  hike: 'mountain',
  swim: 'waves',
  other: 'watch',
};

export function outingSeconds(outing: Pick<WatchSession, 'startAt' | 'endAt'>): number {
  return Math.max(0, (Date.parse(outing.endAt) - Date.parse(outing.startAt)) / 1000);
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

export function formatKm(metres: number): string {
  return `${formatNumber(metres / 1000, metres < 10_000 ? 2 : 1)} km`;
}

// On foot: minutes per km ("5'42/km"); on wheels or in water: km/h.
export function formatPace(outing: WatchSession): string | null {
  const seconds = outingSeconds(outing);
  if (!outing.distanceM || outing.distanceM < 50 || seconds <= 0) return null;
  if (outing.kind === 'walk' || outing.kind === 'run' || outing.kind === 'hike') {
    const perKm = seconds / (outing.distanceM / 1000);
    return `${Math.floor(perKm / 60)}'${String(Math.round(perKm % 60)).padStart(2, '0')}/km`;
  }
  return `${formatNumber((outing.distanceM / 1000 / seconds) * 3600, 1)} km/h`;
}

export function outingWhen(outing: Pick<WatchSession, 'startAt'>): string {
  const start = new Date(outing.startAt);
  return `${formatDate(start, { weekday: 'short', day: 'numeric', month: 'short' })} · ${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
}
