import type { Lap, Streams } from "../../../functions/src/sport/detail";
import { isRun, type Activity, type AthleteProfile, type HealthDay } from "../data/types";
import { formatPace } from "./format";

/**
 * What the app reads in the training on its own, without any AI: the kind of
 * session, its load, pace at equal heart rate, trends, and the links with sleep
 * and resting heart rate. Pure functions, tested in test/training.test.ts.
 */

const DAY = 86_400_000;
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Mean of the middle half: smoother than a median, and still deaf to one odd value. */
function middleMean(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const cut = Math.floor(s.length / 4);
  return mean(s.slice(cut, s.length - cut));
}

/* ------------------------------ Heart ------------------------------ */

export interface Heart {
  max: number;
  rest: number;
  /** False while one of the two is guessed from the data. */
  known: boolean;
}

/** Your own values when set, otherwise the highest heart rate seen and the usual resting one. */
export function heart(profile: AthleteProfile | null, activities: Activity[], health: HealthDay[]): Heart {
  const seen = activities
    .map((a) => a.maxHr ?? 0)
    .filter((v) => v > 150 && v < 220)
    .sort((a, b) => b - a);
  const rests = health.slice(0, 30).flatMap((h) => (h.restingHr ? [h.restingHr] : []));
  return {
    // Second highest: a single wrong peak at the wrist must not set every zone.
    max: profile?.maxHr ?? seen[1] ?? seen[0] ?? 195,
    rest: profile?.restHr ?? (rests.length ? Math.round(median(rests)) : 55),
    known: !!profile?.maxHr && !!profile?.restHr,
  };
}

const reserve = (hr: number, h: Heart) => Math.max(0, Math.min(1, (hr - h.rest) / (h.max - h.rest)));
const atReserve = (share: number, h: Heart) => Math.round(h.rest + share * (h.max - h.rest));

export const ZONE_NAMES = ["Récupération", "Endurance", "Tempo", "Seuil", "VO2 max"];
/** Lower bounds of Z1…Z5, at 50 to 90 % of heart rate reserve. */
export const zoneBounds = (h: Heart) => [0.5, 0.6, 0.7, 0.8, 0.9].map((s) => atReserve(s, h));
const zoneOf = (hr: number, bounds: number[]) => Math.max(0, bounds.filter((b) => hr >= b).length - 1);

/** Heart rate at which paces are compared: comfortable endurance, rounded to 5. */
export const referenceHr = (h: Heart) => Math.round(atReserve(0.65, h) / 5) * 5;

/** [heart rate, seconds] pairs, as fine as what is stored allows. */
function heartSamples(a: Activity): [number, number][] {
  if (a.hrHist) return Object.entries(a.hrHist).map(([k, s]) => [Number(k) + 2, s]);
  const laps = a.laps.filter((l) => l.hr);
  if (laps.length > 1) return laps.map((l) => [l.hr!, l.s]);
  return a.avgHr ? [[a.avgHr, a.durationS]] : [];
}

/** Seconds in Z1…Z5; null without heart rate. */
export function timeInZones(a: Activity, h: Heart): number[] | null {
  const samples = heartSamples(a);
  if (!samples.length) return null;
  const bounds = zoneBounds(h);
  const out = [0, 0, 0, 0, 0];
  for (const [hr, s] of samples) out[zoneOf(hr, bounds)] += s;
  return out;
}

/** Banister's training impulse: minutes weighted by how high the heart went. About 60 for an easy 45 min, 120 for a 10 km race. */
export function load(a: Activity, h: Heart): number {
  const trimp = (hr: number, s: number) => {
    const x = reserve(hr, h);
    return (s / 60) * x * 0.64 * Math.exp(1.92 * x);
  };
  const samples = heartSamples(a);
  if (samples.length) return Math.round(samples.reduce((sum, [hr, s]) => sum + trimp(hr, s), 0));
  // No heart rate: a moderate effort for most sports, a light one for strength work.
  const share = ["Workout", "WeightTraining", "Walk", "Yoga"].includes(a.sport) ? 0.35 : 0.6;
  return Math.round(trimp(h.rest + share * (h.max - h.rest), a.durationS));
}

/* ------------------------------ Kind of session ------------------------------ */

export interface Rep {
  m: number;
  s: number;
  pace: number;
  hr: number | null;
  max: number | null;
  cad: number | null;
  /** Elapsed seconds from the start of the session to the end of the repetition. */
  endS: number;
  /** Rest after it, in seconds; null for the last one. */
  restS: number | null;
}

/**
 * Finds the fast blocks from the laps: splits laps into fast and slow at the widest
 * gap in speed, then joins the fast ones that follow each other (automatic 1 km laps).
 */
export function repetitions(laps: Lap[]): Rep[] {
  const real = laps.filter((l) => l.m >= 80 && l.s >= 15);
  if (real.length < 3) return [];
  const bySpeed = real.map((l) => ({ v: l.m / l.s, s: l.s })).sort((a, b) => b.v - a.v);
  const total = real.reduce((x, l) => x + l.s, 0);
  let cut = 0;
  let widest = 1.1;
  let fast = 0;
  for (let i = 0; i < bySpeed.length - 1; i++) {
    fast += bySpeed[i].s;
    const share = fast / total;
    const gap = bySpeed[i].v / bySpeed[i + 1].v;
    if (share >= 0.06 && share <= 0.8 && gap > widest) {
      widest = gap;
      cut = (bySpeed[i].v + bySpeed[i + 1].v) / 2;
    }
  }
  if (!cut) return [];

  const reps: Rep[] = [];
  let open: Lap[] = [];
  let clock = 0;
  let rest = 0;
  const close = (end: number) => {
    if (!open.length) return;
    const s = open.reduce((x, l) => x + l.s, 0);
    const m = open.reduce((x, l) => x + l.m, 0);
    const weighted = (k: "hr" | "cad") => {
      const ok = open.filter((l) => l[k]);
      return ok.length ? Math.round(ok.reduce((x, l) => x + l[k]! * l.s, 0) / ok.reduce((x, l) => x + l.s, 0)) : null;
    };
    const peaks = open.flatMap((l) => (l.max ? [l.max] : []));
    reps.push({ m, s, pace: s / (m / 1000), hr: weighted("hr"), max: peaks.length ? Math.max(...peaks) : null, cad: weighted("cad"), endS: end, restS: null });
    open = [];
  };
  for (const l of laps) {
    const isFast = l.m >= 80 && l.s >= 15 && l.m / l.s >= cut;
    if (isFast) {
      if (!open.length && reps.length) reps[reps.length - 1].restS = Math.round(rest);
      open.push(l);
    } else {
      if (open.length) {
        close(clock);
        rest = 0;
      }
      rest += Math.max(l.e, l.s);
    }
    clock += Math.max(l.e, l.s);
  }
  close(clock);
  return reps;
}

export type Kind = "race" | "intervals" | "tempo" | "long" | "easy" | "steady" | "strength" | "other";
export const KIND_LABEL: Record<Kind, string> = {
  race: "Course officielle",
  intervals: "Fractionné",
  tempo: "Tempo",
  long: "Sortie longue",
  easy: "Endurance",
  steady: "Allure soutenue",
  strength: "Renfo",
  other: "Autre sport",
};

const kinds = new WeakMap<Activity, { max: number; rest: number; kind: Kind }>();
export function kindOf(a: Activity, h: Heart): Kind {
  const known = kinds.get(a);
  if (known && known.max === h.max && known.rest === h.rest) return known.kind;
  const kind = findKind(a, h);
  kinds.set(a, { max: h.max, rest: h.rest, kind });
  return kind;
}

function findKind(a: Activity, h: Heart): Kind {
  if (["Workout", "WeightTraining"].includes(a.sport)) return "strength";
  if (!isRun(a)) return "other";
  if (a.tags.includes("Race")) return "race";
  const reps = repetitions(a.laps);
  // A few short accelerations inside a footing do not make it a workout.
  const strides = reps.length <= 3 && reps.reduce((s, r) => s + r.s, 0) < 420;
  if (reps.length >= 2 && !strides) return "intervals";
  if (reps.length === 1 && reps[0].s >= 480) return "tempo";
  // Without usable laps: Strava's tag, or your own description ("3x2km", "20mn tempo").
  if (a.tags.includes("Workout") || /\d\s*[x×]\s*\d/i.test(a.description ?? "")) return "intervals";
  if (/\b(tempo|seuil)\b/i.test(a.description ?? "")) return "tempo";
  if (a.durationS >= 75 * 60 || a.distanceM >= 15_000) return "long";
  return a.avgHr && reserve(a.avgHr, h) > 0.74 ? "steady" : "easy";
}

/* ------------------------------ Pace at equal heart rate ------------------------------ */

/**
 * The pace this run would have had at the reference heart rate: the fair way to compare
 * two endurance runs. Speed grows about linearly with heart rate above rest. Null when the
 * run cannot be compared: intervals, races, hills, too short, or a heart rate too far off.
 */
export function paceAtReference(a: Activity, h: Heart): number | null {
  const kind = kindOf(a, h);
  if ((kind !== "easy" && kind !== "long") || !a.avgHr || a.durationS < 20 * 60 || a.distanceM < 3000 || a.sport !== "Run") return null;
  if ((a.elevationM ?? 0) / (a.distanceM / 1000) > 15) return null;
  const x = reserve(a.avgHr, h);
  if (x < 0.5 || x > 0.8) return null;
  const v = (a.distanceM / a.durationS) * ((referenceHr(h) - h.rest) / (a.avgHr - h.rest));
  return 1000 / v;
}

export interface PacePoint {
  id: string;
  date: Date;
  pace: number;
  /** Average of the 28 days up to this run, without the runs furthest off. */
  trend: number;
}

/** Comparable runs, oldest first. */
export function paceSeries(activities: Activity[], h: Heart): PacePoint[] {
  const points = activities
    .flatMap((a) => {
      const pace = paceAtReference(a, h);
      return pace ? [{ id: a.id, date: a.date, pace }] : [];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return points.map((p) => {
    const around = points.filter((q) => q.date <= p.date && p.date.getTime() - q.date.getTime() <= 28 * DAY).map((q) => q.pace);
    return { ...p, trend: middleMean(around) };
  });
}

export interface PaceTrend {
  hr: number;
  now: number;
  before: number | null;
  /** Seconds per km: negative is faster. */
  diff: number | null;
  runs: number;
  runsBefore: number;
  /** Degrees between the two periods, when both are known (heat slows down by itself). */
  tempDiff: number | null;
}

/** Last 4 weeks against the 6 before; at least 3 comparable runs on each side. */
export function paceTrend(activities: Activity[], h: Heart, now = new Date()): PaceTrend | null {
  const within = (from: number, to: number) =>
    activities.flatMap((a) => {
      const age = (now.getTime() - a.date.getTime()) / DAY;
      const pace = age >= from && age < to ? paceAtReference(a, h) : null;
      return pace ? [{ pace, temp: a.temperatureC }] : [];
    });
  const recent = within(0, 28);
  const older = within(28, 70);
  if (recent.length < 2) return null;
  const temps = (l: typeof recent) => l.flatMap((x) => (x.temp === null ? [] : [x.temp]));
  const enough = older.length >= 3 && recent.length >= 3;
  const current = median(recent.map((x) => x.pace));
  const before = enough ? median(older.map((x) => x.pace)) : null;
  return {
    hr: referenceHr(h),
    now: current,
    before,
    diff: before === null ? null : Math.round(current - before),
    runs: recent.length,
    runsBefore: older.length,
    tempDiff: enough && temps(recent).length > 1 && temps(older).length > 1 ? Math.round(mean(temps(recent)) - mean(temps(older))) : null,
  };
}

/* ------------------------------ Volume and load ------------------------------ */

export interface Totals {
  sessions: number;
  runs: number;
  km: number;
  durationS: number;
  load: number;
}

export function totals(list: Activity[], h: Heart): Totals {
  const runs = list.filter(isRun);
  return {
    sessions: list.length,
    runs: runs.length,
    km: Math.round(runs.reduce((s, a) => s + a.distanceM, 0) / 100) / 10,
    durationS: list.reduce((s, a) => s + a.durationS, 0),
    load: list.reduce((s, a) => s + load(a, h), 0),
  };
}

/** This month so far, last month on the same day, and last month in full. */
export function monthComparison(activities: Activity[], h: Heart, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const before = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  // The 31st compares with the whole of a shorter month.
  const sameDay = new Date(Math.min(new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), 23, 59, 59).getTime(), start.getTime() - 1));
  const last = activities.filter((a) => a.date >= before && a.date < start);
  return {
    current: totals(
      activities.filter((a) => a.date >= start && a.date <= now),
      h,
    ),
    previousToDate: totals(
      last.filter((a) => a.date <= sameDay),
      h,
    ),
    previous: totals(last, h),
  };
}

export interface Bucket extends Totals {
  start: Date;
}

const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

export function byWeek(activities: Activity[], h: Heart, count: number, now = new Date()): Bucket[] {
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(monday(now), -7 * (count - 1 - i));
    const end = addDays(start, 7);
    return {
      start,
      ...totals(
        activities.filter((a) => a.date >= start && a.date < end),
        h,
      ),
    };
  });
}

export function byMonth(activities: Activity[], h: Heart, count: number, now = new Date()): Bucket[] {
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return {
      start,
      ...totals(
        activities.filter((a) => a.date >= start && a.date < end),
        h,
      ),
    };
  });
}

export interface LoadBalance {
  week: number;
  /** Average week over the last 28 days. */
  usual: number;
  ratio: number;
  state: "low" | "ok" | "high" | "risk";
}

/** The last 7 days against the average week of the last 28: rising too fast is what hurts. */
export function loadBalance(activities: Activity[], h: Heart, now = new Date()): LoadBalance | null {
  const since = (days: number) => activities.filter((a) => a.date <= now && now.getTime() - a.date.getTime() < days * DAY);
  const month = since(28);
  if (month.length < 4) return null;
  const week = totals(since(7), h).load;
  const usual = Math.round(totals(month, h).load / 4);
  const ratio = usual ? Math.round((week / usual) * 100) / 100 : 0;
  // Coming back after a break makes the ratio jump. It is only a risk when the week
  // is also one of the heaviest of the last two months.
  const peak = Math.max(
    ...Array.from(
      { length: 8 },
      (_, i) =>
        totals(
          activities.filter((a) => {
            const age = (now.getTime() - a.date.getTime()) / DAY;
            return age >= 7 * (i + 1) && age < 7 * (i + 2);
          }),
          h,
        ).load,
    ),
  );
  return { week, usual, ratio, state: ratio < 0.8 ? "low" : ratio <= 1.3 ? "ok" : ratio > 1.5 && week > peak * 0.9 ? "risk" : "high" };
}

/** Share of time easy (Z1-Z2), in between (Z3) and hard (Z4-Z5) over the last `days`. */
export function intensity(activities: Activity[], h: Heart, days = 28, now = new Date()) {
  const zones = activities.filter((a) => isRun(a) && a.date <= now && now.getTime() - a.date.getTime() < days * DAY).flatMap((a) => timeInZones(a, h) ?? []);
  const sums = [0, 0, 0, 0, 0];
  zones.forEach((s, i) => (sums[i % 5] += s));
  const total = sums.reduce((a, b) => a + b, 0);
  if (total < 3600) return null;
  return { zones: sums, total, easy: (sums[0] + sums[1]) / total, middle: sums[2] / total, hard: (sums[3] + sums[4]) / total };
}

/* ------------------------------ Race times ------------------------------ */

export const DISTANCES = { "5k": 5000, "10k": 10_000, half: 21_097.5 } as const;
export type Distance = keyof typeof DISTANCES;
export const DISTANCE_LABEL: Record<Distance, string> = { "5k": "5 km", "10k": "10 km", half: "Semi" };

export interface Effort {
  distance: Distance;
  s: number;
  date: Date;
  /** An official time typed in the profile, rather than the watch's. */
  official: boolean;
}

/** "Officiel : 42:10" or "Temps officiel 1h38:20" in the description of a race, in seconds. */
export function officialTime(description: string | null): number | null {
  const m = description?.match(/officiel\w*\s*:?\s*(?:(\d)\s*[h:]\s*)?(\d{1,2})[:'](\d{2})/i);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Best recent times. An official time replaces what the watch measured over that distance: GPS often flatters. */
export function recentBests(activities: Activity[], profile: AthleteProfile | null, now = new Date(), days = 150): Effort[] {
  const recent = (d: Date) => now.getTime() - d.getTime() < days * DAY && d <= now;
  const official = activities.flatMap((a) => {
    const s = a.tags.includes("Race") && recent(a.date) ? officialTime(a.description) : null;
    return s ? [{ a, s }] : [];
  });
  return (Object.keys(DISTANCES) as Distance[]).flatMap((distance): Effort[] => {
    const own = profile?.records?.[distance];
    const known: Effort[] = official.filter(({ a }) => close(a.distanceM, DISTANCES[distance], 0.04)).map(({ a, s }) => ({ distance, s, date: a.date, official: true }));
    if (own && recent(new Date(own.date))) known.push({ distance, s: own.s, date: new Date(own.date), official: true });
    if (known.length) return [known.sort((x, y) => x.s - y.s)[0]];
    // Where the official time is known, the watch's splits of that race are known to be flattering.
    const watch = activities.filter((a) => a.best[distance] && recent(a.date) && !official.some((o) => o.a.id === a.id)).sort((a, b) => a.best[distance] - b.best[distance])[0];
    return watch ? [{ distance, s: watch.best[distance], date: watch.date, official: false }] : [];
  });
}

/** Riegel's formula: a time over one distance says what to expect over another. */
export const riegel = (s: number, from: number, to: number) => s * (to / from) ** 1.06;

/** Expected time over `meters`, from the recent effort that says the most (the closest distance wins ties). */
export function predict(efforts: Effort[], meters: number): { s: number; from: Effort } | null {
  const all = efforts.map((from) => ({ s: riegel(from.s, DISTANCES[from.distance], meters), from }));
  // A 5 km says little about a half marathon when a longer effort exists.
  const long = meters > 15_000 ? all.filter((p) => p.from.distance !== "5k") : all;
  return (long.length ? long : all).sort((a, b) => a.s - b.s)[0] ?? null;
}

/* ------------------------------ Links with health ------------------------------ */

export interface Comparison {
  /** Mean of each group. */
  a: number;
  b: number;
  nA: number;
  nB: number;
  diff: number;
  /** The gap clearly stands out from the usual spread. */
  clear: boolean;
}

/** Compares two groups; null below 4 values on either side: too little to say anything. A gap under `least` never counts as clear. */
export function compareGroups(a: number[], b: number[], least = 0): Comparison | null {
  if (a.length < 4 || b.length < 4) return null;
  const variance = (x: number[], m: number) => x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1);
  const [mA, mB] = [mean(a), mean(b)];
  const error = Math.sqrt(variance(a, mA) / a.length + variance(b, mB) / b.length);
  return { a: mA, b: mB, nA: a.length, nB: b.length, diff: mA - mB, clear: Math.abs(mA - mB) >= least && (error > 0 ? Math.abs(mA - mB) / error >= 2 : mA !== mB) };
}

export const GOOD_NIGHT_MIN = 7 * 60;

export interface HealthLinks {
  /** Pace against your own usual (s/km) after nights of 7 h or more (a) and shorter ones (b). */
  sleepOnPace: Comparison | null;
  /** Minutes asleep after an evening session (a) and after other days (b). */
  eveningOnSleep: Comparison | null;
  /** Resting heart rate the morning after a hard day (a) and after other days (b). */
  loadOnRest: Comparison | null;
  /** Nights and runs that could be matched so far. */
  nights: number;
  matchedRuns: number;
}

export function healthLinks(activities: Activity[], health: HealthDay[], h: Heart): HealthLinks {
  const byDay = new Map(health.map((d) => [d.day, d]));
  const points = paceSeries(activities, h);

  const rested: number[] = [];
  const short: number[] = [];
  for (const p of points) {
    const night = byDay.get(dayKey(p.date))?.sleep;
    const around = points.filter((q) => q.id !== p.id && Math.abs(q.date.getTime() - p.date.getTime()) <= 28 * DAY).map((q) => q.pace);
    if (!night || around.length < 3) continue;
    (night.asleepMin >= GOOD_NIGHT_MIN ? rested : short).push(p.pace - median(around));
  }

  const loads = new Map<string, number>();
  const evenings = new Set<string>();
  for (const a of activities) {
    const key = dayKey(a.date);
    loads.set(key, (loads.get(key) ?? 0) + load(a, h));
    if (a.date.getHours() + a.date.getMinutes() / 60 + a.durationS / 3600 >= 20) evenings.add(key);
  }
  const daily = [...loads.values()].sort((a, b) => a - b);
  const hard = daily.length ? daily[Math.floor(daily.length * 0.6)] : Infinity;

  const after: number[] = [];
  const other: number[] = [];
  const restHard: number[] = [];
  const restOther: number[] = [];
  for (const d of health) {
    const [y, m, day] = d.day.split("-").map(Number);
    const eve = dayKey(new Date(y, m - 1, day - 1));
    if (d.sleep) (evenings.has(eve) ? after : other).push(d.sleep.asleepMin);
    if (d.restingHr) ((loads.get(eve) ?? 0) >= hard ? restHard : restOther).push(d.restingHr);
  }
  return {
    sleepOnPace: compareGroups(rested, short, 4),
    eveningOnSleep: compareGroups(after, other, 15),
    loadOnRest: compareGroups(restHard, restOther, 1),
    nights: health.filter((d) => d.sleep).length,
    matchedRuns: rested.length + short.length,
  };
}

/** Resting heart rate over the last 7 mornings against the 28 before. */
export function restingTrend(health: HealthDay[], now = new Date()): { now: number; usual: number; diff: number } | null {
  const age = (d: HealthDay) => Math.round((startOfDay(now).getTime() - startOfDay(new Date(`${d.day}T12:00`)).getTime()) / DAY);
  const values = (from: number, to: number) => health.flatMap((d) => (d.restingHr && age(d) >= from && age(d) < to ? [d.restingHr] : []));
  const week = values(0, 7);
  const before = values(7, 35);
  if (week.length < 3 || before.length < 5) return null;
  return { now: Math.round(mean(week)), usual: Math.round(mean(before)), diff: Math.round(mean(week) - mean(before)) };
}

export interface Readiness {
  level: "go" | "easy" | "rest";
  title: string;
  reasons: { text: string; good: boolean }[];
}

/** Today's shape from last night, resting heart rate and recent load. Null without this morning's data. */
export function readiness(activities: Activity[], health: HealthDay[], h: Heart, now = new Date()): Readiness | null {
  const today = health.find((d) => d.day === dayKey(now));
  if (!today || (!today.sleep && !today.restingHr)) return null;
  const past = health.filter((d) => d.day < today.day).slice(0, 28);
  const reasons: Readiness["reasons"] = [];
  let strain = 0;

  if (today.sleep) {
    const nights = past.flatMap((d) => (d.sleep ? [d.sleep.asleepMin] : []));
    const min = today.sleep.asleepMin;
    const text = `Nuit de ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
    const poor = min < 6 * 60 || (nights.length >= 5 && min < mean(nights) - 75);
    if (poor) strain += min < 5 * 60 ? 2 : 1;
    reasons.push({ text: poor ? `${text}, courte` : text, good: !poor });
  }
  const rests = past.flatMap((d) => (d.restingHr ? [d.restingHr] : []));
  if (today.restingHr && rests.length >= 5) {
    const gap = Math.round(today.restingHr - mean(rests));
    if (gap >= 5) strain += 2;
    else if (gap >= 3) strain += 1;
    reasons.push({ text: gap >= 3 ? `FC au repos ${today.restingHr}, ${gap} de plus que d'habitude` : `FC au repos normale (${today.restingHr})`, good: gap < 3 });
  }
  const balance = loadBalance(activities, h, now);
  if (balance && balance.state !== "low" && balance.state !== "ok") {
    strain += balance.state === "risk" ? 2 : 1;
    reasons.push({ text: `Charge ${Math.round((balance.ratio - 1) * 100)} % au-dessus de ton habitude`, good: false });
  }
  const yesterday = dayKey(addDays(now, -1));
  if (activities.some((a) => dayKey(a.date) === yesterday && ["race", "intervals", "tempo", "long"].includes(kindOf(a, h)))) {
    strain += 1;
    reasons.push({ text: "Grosse séance hier", good: false });
  }
  const level = strain === 0 ? "go" : strain <= 2 ? "easy" : "rest";
  return { level, title: { go: "Prêt pour une grosse séance", easy: "Plutôt une séance facile", rest: "Mieux vaut récupérer" }[level], reasons };
}

/* ------------------------------ One session ------------------------------ */

/** Pace of the work: repetitions for a quality session, the whole run otherwise. */
export function keyPace(a: Activity, h: Heart): { pace: number; hr: number | null } | null {
  const kind = kindOf(a, h);
  if (kind === "intervals" || kind === "tempo") {
    const reps = repetitions(a.laps);
    if (!reps.length) return null;
    const s = reps.reduce((x, r) => x + r.s, 0);
    const withHr = reps.filter((r) => r.hr);
    return {
      pace: s / (reps.reduce((x, r) => x + r.m, 0) / 1000),
      hr: withHr.length ? Math.round(withHr.reduce((x, r) => x + r.hr! * r.s, 0) / withHr.reduce((x, r) => x + r.s, 0)) : null,
    };
  }
  return a.paceSecKm ? { pace: a.paceSecKm, hr: a.avgHr } : null;
}

function close(x: number, y: number, tolerance: number) {
  return Math.abs(x - y) <= tolerance * Math.max(x, y);
}

/** Earlier sessions of the same kind and size, latest first. */
export function similarSessions(a: Activity, activities: Activity[], h: Heart, count = 6): Activity[] {
  const kind = kindOf(a, h);
  if (!isRun(a)) return [];
  const size = (x: Activity) => {
    const reps = kind === "intervals" ? repetitions(x.laps) : [];
    return reps.length ? median(reps.map((r) => r.s)) : null;
  };
  const own = size(a);
  return activities
    .filter((b) => b.date < a.date && kindOf(b, h) === kind)
    .filter((b) => {
      if (kind === "intervals") return own !== null && size(b) !== null && close(own, size(b)!, 0.3);
      return close(a.distanceM, b.distanceM, kind === "race" ? 0.1 : 0.35);
    })
    .sort((x, y) => y.date.getTime() - x.date.getTime())
    .slice(0, count);
}

/** Beats lost in the minute after each repetition. */
export function recoveries(reps: Rep[], s: Streams): (number | null)[] {
  const at = (t: number) => {
    let best = -1;
    for (let i = 0; i < s.t.length; i++) if (best < 0 || Math.abs(s.t[i] - t) < Math.abs(s.t[best] - t)) best = i;
    return best >= 0 && Math.abs(s.t[best] - t) <= 20 ? s.hr[best] : null;
  };
  return reps.map((r) => {
    if (!s.hr.length || r.restS === null || r.restS < 55) return null;
    // The peak around the end: laps and curves are not aligned to the second.
    const peak = s.t.flatMap((t, i) => (t >= r.endS - 20 && t <= r.endS + 10 && s.hr[i] ? [s.hr[i]] : []));
    const [end, later] = [peak.length ? Math.max(...peak) : null, at(r.endS + 60)];
    return end && later ? end - later : null;
  });
}

export interface Finding {
  tone: "good" | "warn" | "info";
  text: string;
}

const seconds = (s: number) => `${Math.round(Math.abs(s))} s/km`;

/** What to take away from a session, strongest first. */
export function findings(a: Activity, activities: Activity[], health: HealthDay[], h: Heart): Finding[] {
  const out: Finding[] = [];
  const kind = kindOf(a, h);
  const reps = kind === "intervals" ? repetitions(a.laps) : [];

  if (reps.length >= 3 || (reps.length === 2 && reps[0].s >= 240)) {
    const paces = reps.map((r) => r.pace);
    // First third against last third: one repetition alone can be a GPS slip.
    const third = Math.ceil(reps.length / 3);
    const [first, last] = [mean(paces.slice(0, third)), mean(paces.slice(-third))];
    const fade = last - first;
    const spread = Math.max(...paces) - Math.min(...paces);
    // GPS is off by several seconds per km over short repetitions.
    const margin = reps[0].s < 150 ? 10 : 6;
    if (spread <= margin) out.push({ tone: "good", text: `Répétitions très régulières : ${Math.round(spread)} s/km entre la plus rapide et la plus lente.` });
    else if (fade > margin)
      out.push({ tone: "warn", text: `Tu finis ${seconds(fade)} plus lent que tu n'as commencé (${formatPace(first)} → ${formatPace(last)}). Pars un peu moins vite.` });
    else if (fade < -margin) out.push({ tone: "good", text: `Tu accélères jusqu'au bout : ${seconds(fade)} de mieux à la fin qu'au début.` });
    else out.push({ tone: "info", text: `Allures irrégulières : ${Math.round(spread)} s/km d'écart entre tes répétitions.` });
    const warmUp = reps[0].endS - reps[0].s;
    if (warmUp < 9 * 60) out.push({ tone: "warn", text: `Échauffement court (${Math.round(warmUp / 60)} min). Vise au moins 10 min avant une séance rapide.` });
  }

  const pace = paceAtReference(a, h);
  if (pace) {
    const before = activities.filter((b) => b.date < a.date && a.date.getTime() - b.date.getTime() <= 35 * DAY).flatMap((b) => paceAtReference(b, h) ?? []);
    if (before.length >= 3) {
      const gap = pace - median(before);
      if (Math.abs(gap) < 6) out.push({ tone: "info", text: `Même niveau que tes ${before.length} derniers footings à FC égale.` });
      else out.push({ tone: gap < 0 ? "good" : "warn", text: `À FC égale, ${seconds(gap)} plus ${gap < 0 ? "rapide" : "lent"} que tes ${before.length} derniers footings.` });
    }
  }

  const zones = timeInZones(a, h);
  if ((kind === "easy" || kind === "long") && zones) {
    const above = (zones[2] + zones[3] + zones[4]) / zones.reduce((x, y) => x + y, 0);
    const top = zoneBounds(h)[2];
    if (above > 0.2)
      out.push({ tone: "warn", text: `${Math.round(above * 100)} % du temps au-dessus de ta zone d'endurance (${top} bpm). Ralentis pour que ce soit vraiment facile.` });
    else out.push({ tone: "good", text: `Bien resté en endurance : ${Math.round((1 - above) * 100)} % du temps sous ${top} bpm.` });
  }
  if ((kind === "easy" || kind === "long" || kind === "steady") && a.driftPct !== null) {
    // Shorter runs drift more by chance.
    if (a.driftPct > (a.durationS >= 45 * 60 ? 5 : 8))
      out.push({
        tone: "warn",
        text: `Ton cœur dérive de ${a.driftPct.toLocaleString("fr-FR")} % en deuxième moitié${(a.temperatureC ?? 0) >= 20 ? ", la chaleur y est pour quelque chose" : " : fatigue ou départ trop rapide"}.`,
      });
    else if (a.durationS >= 45 * 60) out.push({ tone: "good", text: `Cœur stable jusqu'au bout (dérive de ${Math.max(0, a.driftPct).toLocaleString("fr-FR")} %).` });
  }

  const twin = kind === "intervals" ? similarSessions(a, activities, h, 1)[0] : undefined;
  const [mine, theirs] = [keyPace(a, h), twin ? keyPace(twin, h) : null];
  // The heart lags behind on short repetitions: comparing efforts would mean nothing.
  if (mine && theirs && mine.hr && theirs.hr && reps.length && reps[0].s >= 150) {
    const gap = mine.pace - theirs.pace;
    const beats = mine.hr - theirs.hr;
    if (gap <= -4 && beats <= 2)
      out.push({ tone: "good", text: `${seconds(gap)} plus rapide que la dernière séance du genre, sans forcer plus (${beats > 0 ? "+" : ""}${beats} bpm).` });
    else if (gap >= 4 && beats >= -2) out.push({ tone: "warn", text: `${seconds(gap)} plus lent que la dernière séance du genre pour le même effort.` });
  }

  const morning = health.find((d) => d.day === dayKey(a.date));
  if (morning?.sleep && morning.sleep.asleepMin < 6 * 60) {
    out.push({
      tone: "info",
      text: `Courte nuit avant (${Math.floor(morning.sleep.asleepMin / 60)} h ${String(morning.sleep.asleepMin % 60).padStart(2, "0")}) : à garder en tête en lisant ces chiffres.`,
    });
  }
  const balance = loadBalance(activities, h, new Date(a.date.getTime() + 1));
  if (balance?.state === "risk")
    out.push({ tone: "warn", text: `Avec cette séance, ta semaine pèse ${Math.round((balance.ratio - 1) * 100)} % de plus que d'habitude. Prévois du repos.` });
  return out;
}

/** "3 × 2 km", "8 × 1 min": what the repetitions were meant to be. */
export function repsLabel(reps: Rep[]): string | null {
  if (reps.length < 2) return null;
  const spread = (a: number[]) => (Math.max(...a) - Math.min(...a)) / mean(a);
  const [m, s] = [median(reps.map((r) => r.m)), median(reps.map((r) => r.s))];
  const byTime =
    spread(reps.map((r) => r.s)) < spread(reps.map((r) => r.m)) || (Math.abs(s - Math.round(s / 60) * 60) <= 2 && s < 300 && Math.abs(m - Math.round(m / 100) * 100) > 15);
  if (Math.min(spread(reps.map((r) => r.m)), spread(reps.map((r) => r.s))) > 0.25) return `${reps.length} blocs rapides`;
  if (byTime) {
    const t = Math.max(15, Math.round(s / 15) * 15);
    return `${reps.length} × ${t % 60 === 0 ? `${t / 60} min` : t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${t % 60}`}`;
  }
  const round = [1000, 500, 100, 50].map((u) => Math.round(m / u) * u).find((v) => v && Math.abs(v - m) / m <= 0.05) ?? Math.round(m / 50) * 50;
  return `${reps.length} × ${round >= 1000 ? `${(round / 1000).toLocaleString("fr-FR")} km` : `${round} m`}`;
}

/** Strava's automatic names say nothing: replaced by what the session was. */
const AUTO_NAME = /^(course à pied|(morning|lunch|afternoon|evening|night) (run|workout)|entraînement)\b/i;
export function titleOf(a: Activity, h: Heart): string {
  if (!AUTO_NAME.test(a.name.trim())) return a.name;
  const kind = kindOf(a, h);
  return (kind === "intervals" ? repsLabel(repetitions(a.laps)) : null) ?? KIND_LABEL[kind];
}
