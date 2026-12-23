import type { Lap, Streams } from "../../../functions/src/sport/detail";
import { cardiacDrift } from "../../../functions/src/sport/detail";
import type { Activity, AthleteProfile, HealthDay, PlannedSession } from "./types";

/**
 * Five months of invented training: footings that slowly get faster at equal heart
 * rate, one quality session and one long run a week, a race, and nights that weigh
 * a little on the next run. Deterministic, so the demo looks the same on every load.
 */
const REST = 50;
const MAX = 198;

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const rand = seeded(7);
const today = new Date();
const at = (days: number, hour: number, minute = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, hour, minute);
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const wobble = (size: number) => (rand() - 0.5) * 2 * size;

export const demoHealth: HealthDay[] = Array.from({ length: 90 }, (_, i) => {
  const asleepMin = Math.round(430 + wobble(65));
  const end = at(i, 7, 10);
  return {
    day: key(end),
    sleep: {
      start: new Date(end.getTime() - (asleepMin + 25) * 60_000),
      end,
      asleepMin,
      deepMin: Math.round(asleepMin * 0.16),
      remMin: Math.round(asleepMin * 0.22),
      coreMin: Math.round(asleepMin * 0.62),
      awakeMin: 15,
    },
    restingHr: Math.round(51 + wobble(2)),
  };
});
const nightBefore = (days: number) => demoHealth[days]?.sleep?.asleepMin ?? 430;

const streams = new Map<string, Partial<Streams>>();
export const demoStreams = (id: string) => streams.get(id) ?? null;

export const keepDemoStreams = (id: string, s: Partial<Streams>) => streams.set(id, s);

/** An invented loop along the Seine, as long as the run. */
function loop(meters: number): string {
  const out: [number, number][] = [];
  const size = meters / 111_000 / 6.6;
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * 2 * Math.PI;
    const r = size * (1 + 0.22 * Math.sin(3 * a) + 0.1 * Math.cos(5 * a));
    out.push([48.853 + r * Math.sin(a) * 0.75, 2.35 + (r * Math.cos(a) * 1.35) / Math.cos((48.85 * Math.PI) / 180)]);
  }
  let [lat, lng] = [0, 0];
  const encode = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    for (; n >= 32; n >>= 5) s += String.fromCharCode((32 | (n & 31)) + 63);
    return s + String.fromCharCode(n + 63);
  };
  return out
    .map(([y, x]) => {
      const [iy, ix] = [Math.round(y * 1e5), Math.round(x * 1e5)];
      const s = encode(iy - lat) + encode(ix - lng);
      [lat, lng] = [iy, ix];
      return s;
    })
    .join("");
}

interface Block {
  m: number;
  pace: number;
  hr: number;
}

/** Builds a run from its blocks: laps, curves, heart rate histogram. */
function run(id: string, name: string, days: number, hour: number, blocks: Block[], extra: Partial<Activity> = {}): Activity {
  const s: Streams = { t: [], d: [], v: [], hr: [], cad: [], alt: [] };
  const laps: Lap[] = [];
  let t = 0;
  let d = 0;
  let hr = 95;
  const hist: Record<string, number> = {};
  for (const b of blocks) {
    const start = { t, sum: 0, n: 0, max: 0 };
    const seconds = Math.round((b.m / 1000) * b.pace);
    for (let x = 0; x < seconds; x += 10) {
      hr += (b.hr - hr) * 0.16 + wobble(1.2);
      const v = 1000 / (b.pace * (1 + wobble(0.02)));
      s.t.push(t + x);
      s.d.push(Math.round(d + (x / seconds) * b.m));
      s.v.push(Math.round(v * 100) / 100);
      s.hr.push(Math.round(hr));
      s.cad.push(Math.round(164 + (330 - b.pace) * 0.12 + wobble(2)));
      s.alt.push(Math.round(35 + 6 * Math.sin((d + x * v) / 900)));
      const k = String(Math.floor(hr / 5) * 5);
      hist[k] = (hist[k] ?? 0) + 10;
      start.sum += hr;
      start.n++;
      start.max = Math.max(start.max, hr);
    }
    t += seconds;
    d += b.m;
    laps.push({ m: b.m, s: seconds, e: seconds, hr: Math.round(start.sum / start.n), max: Math.round(start.max), cad: Math.round(164 + (330 - b.pace) * 0.12) });
  }
  streams.set(id, { ...s, poly: loop(d) });
  return {
    id,
    name,
    sport: "Run",
    date: at(days, hour, 10),
    distanceM: Math.round(d),
    durationS: t,
    elevationM: Math.round((d / 1000) * 5),
    avgHr: Math.round(s.hr.reduce((a, b) => a + b, 0) / s.hr.length),
    maxHr: Math.max(...s.hr),
    paceSecKm: Math.round(t / (d / 1000)),
    relativeEffort: null,
    report: null,
    cadence: Math.round(s.cad.reduce((a, b) => a + b, 0) / s.cad.length),
    temperatureC: Math.round(22 - ((150 - days) / 150) * 13 + wobble(3)),
    tags: [],
    description: null,
    location: "Lille, France",
    laps,
    best: {},
    hrHist: hist,
    driftPct: cardiacDrift(s),
    feeling: null,
    strength: null,
    sending: null,
    ...extra,
  };
}

/** `pace` is the pace at 145 bpm: a run at another heart rate is that much faster or slower. */
const km = (n: number, pace: number, hr: number): Block[] => blocksOf(n, (pace * (145 - REST)) / (hr - 5 - REST), hr);
const blocksOf = (n: number, pace: number, hr: number): Block[] => Array.from({ length: n }, (_, i) => ({ m: 1000, pace: pace + wobble(6), hr: hr - 8 + Math.min(i, 5) * 2 }));

function build(): Activity[] {
  const list: Activity[] = [];
  for (let days = 150; days >= 0; days--) {
    const weekday = at(days, 12).getDay();
    // Fitness: about 25 s/km gained over the five months.
    const gain = ((150 - days) / 150) * 25;
    const tired = (430 - nightBefore(days)) * 0.12;
    const easy = 365 - gain + tired + wobble(5);
    const hour = rand() > 0.5 ? 19 : 12;
    if (weekday === 1 && rand() > 0.15) list.push(run(`strava_d${days}`, "Footing", days, hour, km(7 + Math.round(rand() * 2), easy, 146)));
    if (weekday === 3) {
      const reps = days % 14 < 7 ? { n: 3, m: 2000, pace: 256 - gain * 0.55, hr: 182 } : { n: 6, m: 800, pace: 243 - gain * 0.55, hr: 184 };
      const blocks: Block[] = [...km(2, easy, 142)];
      for (let i = 0; i < reps.n; i++) blocks.push({ m: reps.m, pace: reps.pace + i * 1.5 + wobble(2), hr: reps.hr + i }, { m: 330, pace: 365, hr: 150 });
      blocks.push(...km(2, easy, 150));
      list.push(run(`strava_d${days}`, `${reps.n} × ${reps.m} m`, days, 18, blocks, { tags: ["Workout"] }));
    }
    if (weekday === 5 && rand() > 0.35) list.push(run(`strava_d${days}`, "Footing du soir", days, 20, km(6, easy, 143)));
    if (weekday === 0) list.push(run(`strava_d${days}`, "Sortie longue", days, 10, km(14 + Math.round(((150 - days) / 150) * 3), easy, 149)));
    if (weekday === 2) {
      list.push({
        ...run(`strava_s${days}`, "Renfo A", days, 18, [{ m: 100, pace: 600, hr: 110 }]),
        id: `app_${days}`,
        sport: "WeightTraining",
        distanceM: 0,
        durationS: 2050,
        paceSecKm: 0,
        avgHr: null,
        maxHr: null,
        cadence: null,
        laps: [],
        hrHist: null,
        driftPct: null,
        location: null,
        elevationM: null,
        temperatureC: null,
        feeling: { effort: null, pain: 1 },
        strength: {
          session: "a",
          sets: [
            ...[0, 1, 2].map(() => ({ exercise: "a1", side: null, reps: 4, seconds: null, weightKg: null })),
            ...[0, 1, 2].flatMap(() => (["left", "right"] as const).map((side) => ({ exercise: "a2", side, reps: 8, seconds: null, weightKg: 10 }))),
            ...[0, 1, 2].flatMap(() => (["left", "right"] as const).map((side) => ({ exercise: "a5", side, reps: null, seconds: 20, weightKg: null }))),
          ],
        },
      });
    }
  }
  // A 10 km race five weeks ago.
  list.push(run("strava_race", "10 km de la ville", 36, 10, blocksOf(10, 251, 184), { tags: ["Race"], best: { "1k": 243, "5k": 1246, "10k": 2510 } }));
  return list.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export const demoActivities = build();

const raceDay = at(-70, 9);
export const demoProfile: AthleteProfile = {
  maxHr: MAX,
  restHr: REST,
  goal: { name: "Semi de printemps", date: key(raceDay), distance: "half", targetS: 93 * 60 },
  records: {},
};

/** Six weeks of plan, written the way a calendar holds it; the two next sessions are to come. */
export const demoPlan: PlannedSession[] = Array.from({ length: 49 }, (_, i) => 42 - i).flatMap((days): PlannedSession[] => {
  const date = at(days, 18, 30);
  const week = Math.min(12, 7 - Math.ceil(days / 7));
  const head = `Plan Semi – Sem ${week}/14`;
  const one = (title: string, text: string) => [{ id: `plan_${days}`, title, description: `${head}\n\n${text}`, start: date }];
  switch (date.getDay()) {
    case 1:
      return one("🏃 Footing 45 min EF", "45 min en EF, entre 5:45 et 6:15/km, FC sous 150.");
    case 3:
      return days % 14 < 7
        ? one("🔑 Seuil 3 × 2 km", "12 min échauffement + gammes\n3 × 2 km à 4:02-4:06/km, récup 2 min en trottinant\n10 min retour au calme\n\nFC sous 184 en fin de bloc.")
        : one("⚡ VMA 6 × 800 m", "12 min échauffement + gammes\n6 × 800 m à 3:50-3:54/km, récup 2 min en trottinant\n10 min retour au calme");
    case 0:
      return one("🏃 Sortie longue 1h30 EF", "1h30 en EF, entre 5:40 et 6:10/km, FC sous 152.");
    default:
      return [];
  }
});
