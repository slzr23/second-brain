/**
 * What the app keeps of a session beyond its summary: laps, best efforts, time per
 * heart rate, cardiac drift and a light version of the curves. Read from the raw
 * answers of Strava's connector ("performance" and "streams").
 *
 * Pure and dependency-free: used by `ingest` here and by the web import.
 */

/** Short keys: laps live inside the activity document. */
export interface Lap {
  /** Metres. */
  m: number;
  /** Moving seconds. */
  s: number;
  /** Elapsed seconds. */
  e: number;
  hr: number | null;
  max: number | null;
  /** Steps per minute. */
  cad: number | null;
}

/** Same length arrays, one entry per sample. */
export interface Streams {
  /** Seconds since the start. */
  t: number[];
  /** Metres. */
  d: number[];
  /** Metres per second. */
  v: number[];
  hr: number[];
  cad: number[];
  alt: number[];
  /** The route, as an encoded polyline. */
  poly?: string;
}

export interface ActivityDetail {
  laps: Lap[];
  /** Fastest time in seconds over "1k", "5k", "10k", "half" within the session, by the watch. */
  best: Record<string, number>;
  /** Seconds spent per 5 bpm step: { "140": 320 } is 320 s between 140 and 144. */
  hrHist: Record<string, number> | null;
  /** How much more heart rate each metre costs in the second half, in %. */
  driftPct: number | null;
}

const BEST: Record<string, string> = { Fastest1k: "1k", Fastest5k: "5k", Fastest10k: "10k", FastestHalfMarathon: "half" };
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r = (v: unknown): number | null => (n(v) ? Math.round(n(v)!) : null);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Calendar ids can hold characters a document id cannot. */
export const planId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 200);

/** Without its empty fields: a file or a routine that lacks a value must not erase the one already stored. */
export function withoutEmpty<T extends object>(data: T): Partial<T> {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))) as Partial<T>;
}

/** Keeps at most `max` samples, evenly spaced, always with the last one. */
export function readStreams(raw: unknown, max = 240): Streams | null {
  const s = rec(raw);
  const t = list(s.time);
  if (t.length < 10) return null;
  const step = Math.max(1, t.length / max);
  const idx = new Set<number>();
  for (let i = 0; i < t.length; i += step) idx.add(Math.floor(i));
  idx.add(t.length - 1);
  const keep = [...idx];
  const pick = (name: string, digits = 0) => {
    const a = list(s[name]);
    if (a.length !== t.length) return [];
    const f = 10 ** digits;
    return keep.map((i) => Math.round((n(a[i]) ?? 0) * f) / f);
  };
  return { t: pick("time"), d: pick("distance"), v: pick("velocity_smooth", 2), hr: pick("heart_rate"), cad: pick("cadence"), alt: pick("altitude") };
}

/** Curves and route together; either can come alone. */
export function withRoute(s: Streams | null, poly: unknown): Partial<Streams> | null {
  const route = typeof poly === "string" && poly.length > 1 ? { poly } : {};
  return s || "poly" in route ? { ...s, ...route } : null;
}

function heartHistogram(t: number[], hr: number[]): Record<string, number> | null {
  if (hr.length !== t.length || t.length < 10) return null;
  const out: Record<string, number> = {};
  for (let i = 1; i < t.length; i++) {
    if (hr[i] < 40) continue;
    const key = String(Math.floor(hr[i] / 5) * 5);
    // A long hole is a pause, not training.
    out[key] = (out[key] ?? 0) + Math.min(60, Math.max(0, t[i] - t[i - 1]));
  }
  return Object.keys(out).length ? out : null;
}

/** Beats per metre, second half against first, once warmed up (10 min) and moving. */
export function cardiacDrift(s: Pick<Streams, "t" | "v" | "hr">): number | null {
  const pts = s.t.map((t, i) => ({ t, v: s.v[i] ?? 0, hr: s.hr[i] ?? 0 })).filter((p) => p.t >= 600 && p.v > 1.5 && p.hr > 60);
  if (pts.length < 40 || pts[pts.length - 1].t - pts[0].t < 1200) return null;
  const half = Math.floor(pts.length / 2);
  const cost = (a: typeof pts) => a.reduce((x, p) => x + p.hr, 0) / a.reduce((x, p) => x + p.v, 0);
  return Math.round((cost(pts.slice(half)) / cost(pts.slice(0, half)) - 1) * 1000) / 10;
}

export function readDetail(performance: unknown, streams: unknown): ActivityDetail | null {
  const p = rec(performance);
  const laps = list(p.laps)
    .map(rec)
    .map((l): Lap => ({ m: Math.round(n(l.distance) ?? 0), s: Math.round(n(l.moving_time) ?? 0), e: Math.round(n(l.elapsed_time) ?? n(l.moving_time) ?? 0), hr: r(l.avg_hr), max: r(l.max_hr), cad: r(l.avg_cadence) }))
    .slice(0, 80);
  const best: Record<string, number> = {};
  for (const b of list(p.best_efforts).map(rec)) {
    const key = BEST[String(b.type_value)];
    if (key && n(b.value)) best[key] = Math.round(n(b.value)!);
  }
  // Every sample here, before they are thinned out for display.
  const all = readStreams(streams, Infinity);
  if (!laps.length && !all) return null;
  return { laps, best, hrHist: all ? heartHistogram(all.t, all.hr) : null, driftPct: all && all.hr.length ? cardiacDrift(all) : null };
}
