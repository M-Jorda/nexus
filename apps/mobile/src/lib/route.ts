import type { RoutePoint } from '@nexus/types';

// Mel, 2026-09-30 — an outing's route from the watch, kept light: one point a
// second makes thousands; Douglas–Peucker keeps the shape (within a few
// metres) with a few hundred.
const MAX_POINTS = 400;
const EARTH_M = 6_371_000;

// Metres on a local plane around `origin` (plenty at a run's scale).
function toXY(point: RoutePoint, origin: RoutePoint): [number, number] {
  const rad = Math.PI / 180;
  return [
    (point.lng - origin.lng) * rad * EARTH_M * Math.cos(origin.lat * rad),
    (point.lat - origin.lat) * rad * EARTH_M,
  ];
}

function distanceToSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function douglasPeucker(points: RoutePoint[], tolerance: number): RoutePoint[] {
  if (points.length <= 2) return points;
  const origin = points[0]!;
  const xy = points.map((point) => toXY(point, origin));
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let distance = tolerance;
    for (let index = first + 1; index < last; index += 1) {
      const d = distanceToSegment(xy[index]!, xy[first]!, xy[last]!);
      if (d > distance) {
        distance = d;
        farthest = index;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

// Tighter first (3 m), looser until it fits.
export function simplifyRoute(points: RoutePoint[]): RoutePoint[] {
  const valid = points.filter(
    (point) =>
      Number.isFinite(point.lat) &&
      Number.isFinite(point.lng) &&
      Math.abs(point.lat) <= 90 &&
      Math.abs(point.lng) <= 180,
  );
  let tolerance = 3;
  let simplified = douglasPeucker(valid, tolerance);
  while (simplified.length > MAX_POINTS && tolerance < 500) {
    tolerance *= 2;
    simplified = douglasPeucker(valid, tolerance);
  }
  return simplified.map((point) => ({
    lat: Math.round(point.lat * 1e6) / 1e6,
    lng: Math.round(point.lng * 1e6) / 1e6,
    ...(point.alt !== undefined ? { alt: Math.round(point.alt) } : {}),
  }));
}

// Total length in metres (for an outing without a distance of its own).
export function routeLengthM(points: RoutePoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const [x, y] = toXY(points[index]!, points[index - 1]!);
    total += Math.hypot(x, y);
  }
  return total;
}
