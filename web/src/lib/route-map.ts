import type { Streams } from "../data/types";

/** Google's encoded polyline → [latitude, longitude] pairs. */
export function decodePolyline(text: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = text.charCodeAt(i++) - 63;
      if (Number.isNaN(b)) return NaN;
      result |= (b & 31) << shift;
      shift += 5;
    } while (b >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    const [dy, dx] = [next(), next()];
    if (Number.isNaN(dy) || Number.isNaN(dx)) break;
    lat += dy;
    lng += dx;
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

const TILE = 256;
const project = ([lat, lng]: [number, number], zoom: number): [number, number] => {
  const size = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
};

export interface RouteView {
  zoom: number;
  /** Route in pixels of the box. */
  path: [number, number][];
  /** Share of the distance done at each point, 0 to 1. */
  along: number[];
  tiles: { x: number; y: number; left: number; top: number }[];
}

/** The closest zoom where the whole route fits, and the map tiles behind it. */
export function fitRoute(points: [number, number][], width: number, height: number, padding = 26): RouteView {
  let zoom = 17;
  let px: [number, number][] = [];
  for (; zoom > 2; zoom--) {
    px = points.map((p) => project(p, zoom));
    const [xs, ys] = [px.map((p) => p[0]), px.map((p) => p[1])];
    if (Math.max(...xs) - Math.min(...xs) <= width - 2 * padding && Math.max(...ys) - Math.min(...ys) <= height - 2 * padding) break;
  }
  const [xs, ys] = [px.map((p) => p[0]), px.map((p) => p[1])];
  const left = (Math.max(...xs) + Math.min(...xs)) / 2 - width / 2;
  const top = (Math.max(...ys) + Math.min(...ys)) / 2 - height / 2;
  const round = (v: number) => Math.round(v * 10) / 10;

  const steps = px.map((p, i) => (i ? Math.hypot(p[0] - px[i - 1][0], p[1] - px[i - 1][1]) : 0));
  const total = steps.reduce((a, b) => a + b, 0) || 1;
  let done = 0;
  const tiles: RouteView["tiles"] = [];
  for (let x = Math.floor(left / TILE); x * TILE < left + width; x++)
    for (let y = Math.floor(top / TILE); y * TILE < top + height; y++) tiles.push({ x, y, left: Math.round(x * TILE - left), top: Math.round(y * TILE - top) });
  return { zoom, path: px.map(([x, y]) => [round(x - left), round(y - top)]), along: steps.map((s) => (done += s) / total), tiles };
}

/** Value of a curve at a share of the distance. */
export function valueAlong(s: Pick<Streams, "d">, values: number[], share: number): number {
  const target = share * s.d[s.d.length - 1];
  let low = 0;
  let high = s.d.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (s.d[mid] < target) low = mid + 1;
    else high = mid;
  }
  return values[low] ?? 0;
}
