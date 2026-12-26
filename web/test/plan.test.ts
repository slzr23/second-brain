import { describe, expect, it } from "vitest";
import { STRAVA_EXERCISE } from "../../functions/src/sport/exercises";
import type { Activity, Lap, PlannedSession } from "../src/data/types";
import { adherence, describeTarget, matchPlan, readPlan, scoreSession, upcoming } from "../src/lib/plan";
import { decodePolyline, fitRoute, valueAlong } from "../src/lib/route-map";
import { EXERCISES } from "../src/lib/strength";
import type { Heart } from "../src/lib/training";

const h: Heart = { max: 200, rest: 50, known: true };
const day = (d: number, hour = 18) => new Date(2026, 4, d, hour);
const plan = (d: number, title: string, text = "", head = "Plan Semi – Sem 3/12"): PlannedSession => ({
  id: `p${d}${title}`,
  title,
  description: `${head}\n\n${text}`,
  start: day(d),
});
const run = (d: number, extra: Partial<Activity> = {}): Activity => ({
  id: `a${d}${extra.name ?? ""}`,
  name: "Course",
  sport: "Run",
  date: day(d),
  distanceM: 8000,
  durationS: 2700,
  elevationM: null,
  avgHr: 145,
  maxHr: 158,
  paceSecKm: 338,
  relativeEffort: null,
  report: null,
  cadence: null,
  temperatureC: null,
  tags: [],
  description: null,
  location: null,
  laps: [],
  best: {},
  hrHist: { "140": 1800, "145": 900 },
  driftPct: null,
  feeling: null,
  strength: null,
  sending: null,
  ...extra,
});
const lap = (m: number, s: number, hr = 150, max = hr): Lap => ({ m, s, e: s, hr, max }) as Lap;
const threshold = plan(
  5,
  "🔑 Seuil 3 × 2 km · 👟 Rapides",
  "15 min échauffement + gammes\n3 × 2 km à 4:00-4:05/km, récup 2 min en trottinant\n10 min retour au calme\n\nFC sous 180.",
);

describe("reading the plan", () => {
  it("reads an easy run", () => {
    expect(readPlan(plan(1, "🏃 Footing 45 min EF", "45 min en EF, entre 5:45 et 6:15/km, FC sous 150."))).toMatchObject({
      kind: "easy",
      minutes: [45, 45],
      pace: [345, 375],
      hrMax: 150,
      week: 3,
      weeks: 12,
    });
  });
  it("reads a workout, its warm-up and its recoveries", () => {
    const t = readPlan(threshold)!;
    expect(t).toMatchObject({ kind: "quality", warmUpMin: 15, coolDownMin: 10, reps: { count: 3, m: 2000, pace: [240, 245], restS: 120, hrMax: 180 } });
    expect(describeTarget(t)).toContain("3 × 2 km à 4:00-4:05");
  });
  it("keeps the strides out of the pace, and tomorrow's workout out of the footing", () => {
    expect(readPlan(plan(2, "🏃 Footing 40 min + 4 lignes droites", "40 min facile\n4 lignes droites à 3:45/km"))).toMatchObject({ kind: "easy", pace: null });
    expect(readPlan(plan(3, "🏃 Footing test 30 min", "30 min facile\nSi tout va bien, mardi 6 × 800 m à 3:50/km"))).toMatchObject({ kind: "easy", reps: null });
  });
  it("ignores the rest of the calendar", () => {
    expect(readPlan({ id: "x", title: "Dentiste", description: null, start: day(4) })).toBeNull();
  });
});

describe("scoring", () => {
  const laps = (paces: number[]) => [
    lap(2500, 900),
    ...paces.flatMap((p, i) => [lap(2000, p * 2, 172, 178), ...(i < paces.length - 1 ? [lap(330, 120, 150)] : [])]),
    lap(1800, 620),
  ];
  const workout = (paces: number[]) => run(5, { laps: laps(paces), distanceM: 10960, durationS: laps(paces).reduce((s, l) => s + l.s, 0), paceSecKm: 285 });
  const score = (p: PlannedSession, a: Activity) => scoreSession(a, matchPlan([p], [a], h).get(a.id)!)!;
  it("gives full marks to a session run as planned", () => {
    expect(score(threshold, workout([242, 243, 242])).total).toBeGreaterThanOrEqual(9.5);
  });
  it("sees a first repetition run too fast", () => {
    const s = score(threshold, workout([228, 243, 252]));
    expect(s.total).toBeLessThan(9.5);
    expect(s.criteria.find((c) => c.name === "Allures")!.text).toContain("premier trop rapide");
  });
  it("points at the heart rate of an easy run done too hard", () => {
    const s = score(plan(1, "🏃 Footing 45 min EF", "45 min en EF, FC sous 150."), run(1, { avgHr: 160, hrHist: { "155": 2700 } }));
    expect(s.verdict).toContain("la FC");
  });
  it("gives no mark on the duration alone", () => {
    const [p, a] = [plan(1, "🏃 Footing 45 min"), run(1)];
    expect(scoreSession(a, matchPlan([p], [a], h).get(a.id)!)).toBeNull();
  });
});

describe("matching", () => {
  const long = plan(10, "🏃 Sortie longue 1h10", "1h10 en EF, FC sous 150.");
  it("adds up a session done in two goes", () => {
    const [a, b] = [run(10, { name: "a" }), run(10, { name: "b", durationS: 1500, date: day(10, 20) })];
    const m = matchPlan([long], [a, b], h);
    expect(m.get(b.id)!.partOf).toBe(a.id);
    expect(scoreSession(a, m.get(a.id)!)!.criteria.find((c) => c.name === "Durée")!.text).toContain("en 2 fois");
  });
  it("matches two swapped sessions to the ones they replace", () => {
    const [footing, workout] = [plan(8, "🏃 Footing 40 min EF", "40 min en EF, FC sous 150."), plan(9, "🔑 Seuil 3 × 2 km", "3 × 2 km à 4:00-4:05/km, récup 2 min")];
    const [doneWorkout, doneFooting] = [run(8, { name: "w", tags: ["Workout"], durationS: 3400, paceSecKm: 290, avgHr: 165 }), run(9, { name: "f", durationS: 2400 })];
    const m = matchPlan([footing, workout], [doneWorkout, doneFooting], h);
    expect(m.get(doneWorkout.id)!.planned).toBe(workout);
    expect(m.get(doneFooting.id)!.planned).toBe(footing);
  });
  it("gives no mark to a workout done where only a footing was planned", () => {
    const a = run(8, { tags: ["Workout"], durationS: 3400, paceSecKm: 290 });
    expect(matchPlan([plan(8, "🏃 Footing 40 min EF", "40 min en EF, FC sous 150.")], [a], h).size).toBe(0);
  });
  it("still compares a workout replaced by an easy run", () => {
    const a = run(5, { durationS: 3000 });
    expect(matchPlan([threshold], [a], h).get(a.id)!.planned).toBe(threshold);
  });
  it("accepts a day's shift, not a run half as long", () => {
    expect(matchPlan([long], [run(11, { durationS: 4100 })], h).size).toBe(1);
    expect(matchPlan([long], [run(11, { durationS: 1800 })], h).size).toBe(0);
  });
  it("counts what is done and what comes next", () => {
    const next = plan(14, "🏃 Footing 40 min", "40 min");
    const acts = [run(10, { durationS: 4200 })];
    const m = matchPlan([long, next], acts, h);
    expect(adherence([long, next], m, acts, day(9), day(16))).toMatchObject({ done: 1, planned: 2 });
    expect(upcoming([long, next], m, day(12)).map((u) => u.planned.id)).toEqual([next.id]);
  });
});

describe("route", () => {
  // Example of Google's own documentation.
  const points = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  it("decodes a polyline", () => {
    expect(points).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]);
  });
  it("fits the box, with map tiles all over it", () => {
    const v = fitRoute(points, 340, 280);
    for (const [x, y] of v.path) expect(x >= 0 && x <= 340 && y >= 0 && y <= 280).toBe(true);
    expect(v.along.at(-1)).toBeCloseTo(1);
    expect(Math.min(...v.tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.max(...v.tiles.map((t) => t.left + 256))).toBeGreaterThanOrEqual(340);
  });
  it("finds a value along the way", () => {
    expect(valueAlong({ d: [0, 100, 200] }, [1, 2, 3], 0.5)).toBe(2);
  });
});

it("every exercise has its Strava name", () => {
  expect(Object.keys(EXERCISES).sort()).toEqual(Object.keys(STRAVA_EXERCISE).sort());
});
