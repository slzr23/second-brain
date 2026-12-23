import { describe, expect, it } from "vitest";
import type { Lap } from "../../functions/src/sport/detail";
import type { Activity, HealthDay } from "../src/data/types";
import * as T from "../src/lib/training";

const h: T.Heart = { max: 200, rest: 50, known: true };
let n = 0;
const run = (date: Date, extra: Partial<Activity> = {}): Activity => ({
  id: `strava_${++n}`, name: "Course à pied en soirée", sport: "Run", date, distanceM: 8000, durationS: 2880, elevationM: 20, avgHr: 145, maxHr: 160, paceSecKm: 360, relativeEffort: null, report: null,
  cadence: 168, temperatureC: 10, tags: [], description: null, location: null, laps: [], best: {}, hrHist: null, driftPct: null, feeling: null, strength: null, ...extra,
});
const lap = (m: number, s: number, hr = 150, e = s): Lap => ({ m, s, e, hr, max: hr + 6, cad: 170 });
const now = new Date(2026, 11, 23, 17);
const ago = (days: number, hour = 12) => new Date(2026, 11, 23 - days, hour);
const day = (days: number, asleepMin: number | null, restingHr: number | null): HealthDay => {
  const end = ago(days, 7);
  return { day: T.dayKey(end), restingHr, sleep: asleepMin === null ? null : { start: new Date(end.getTime() - asleepMin * 60_000), end, asleepMin, deepMin: 60, remMin: 80, coreMin: asleepMin - 140, awakeMin: 5 } };
};

// 3 × 2 km with automatic 1 km laps, a stop during the warm-up and a cool-down.
const threeByTwo = [lap(1000, 345, 122), lap(1000, 350, 134), lap(700, 250, 138), lap(60, 12, 130), lap(240, 84, 128, 180), lap(1000, 250, 158), lap(1000, 246, 169), lap(330, 120, 175), lap(1000, 251, 171), lap(1000, 252, 180), lap(210, 120, 160), lap(1000, 260, 171), lap(1000, 262, 179), lap(1000, 340, 150, 700), lap(1000, 345, 152)];

describe("repetitions", () => {
  it("joins automatic laps into the blocks that were meant", () => {
    const reps = T.repetitions(threeByTwo);
    expect(reps.map((r) => [r.m, r.s])).toEqual([[2000, 496], [2000, 503], [2000, 522]]);
    expect(reps.map((r) => r.restS)).toEqual([120, 120, null]);
    expect(reps[0].endS - reps[0].s).toBe(345 + 350 + 250 + 12 + 180);
    expect(T.repsLabel(reps)).toBe("3 × 2 km");
  });

  it("finds none in a steady run, even with one slow kilometre", () => {
    expect(T.repetitions([328, 334, 339, 349, 420, 319, 322, 344].map((s) => lap(1000, s)))).toEqual([]);
  });

  it("names short ones by time", () => {
    const laps = [lap(1000, 322), ...Array.from({ length: 8 }, (_, i) => [lap(265 + (i % 3) * 5, 61), lap(180, 60)]).flat(), lap(1000, 339)];
    expect(T.repsLabel(T.repetitions(laps))).toBe("8 × 1 min");
  });
});

describe("kind of session", () => {
  it("reads laps, tags, then the description", () => {
    expect(T.kindOf(run(now, { laps: threeByTwo }), h)).toBe("intervals");
    expect(T.kindOf(run(now, { tags: ["Race"], laps: threeByTwo }), h)).toBe("race");
    expect(T.kindOf(run(now, { description: "3x2km avec le vent" }), h)).toBe("intervals");
    expect(T.kindOf(run(now, { description: "20mn tempo" }), h)).toBe("tempo");
    expect(T.kindOf(run(now, { durationS: 5400, distanceM: 15_500 }), h)).toBe("long");
    expect(T.kindOf(run(now), h)).toBe("easy");
    expect(T.kindOf(run(now, { sport: "Soccer" }), h)).toBe("other");
  });
  it("replaces Strava's automatic names only", () => {
    expect(T.titleOf(run(now, { laps: threeByTwo }), h)).toBe("3 × 2 km");
    expect(T.titleOf(run(now, { name: "Avec Léa au canal" }), h)).toBe("Avec Léa au canal");
  });
});

describe("heart", () => {
  it("sets zones on heart rate reserve", () => {
    expect(T.zoneBounds(h)).toEqual([125, 140, 155, 170, 185]);
    expect(T.referenceHr(h)).toBe(150);
    expect(T.timeInZones(run(now, { hrHist: { "110": 100, "140": 600, "150": 300, "180": 50 } }), h)).toEqual([100, 900, 0, 50, 0]);
  });
  it("weighs a hard hour more than an easy one", () => {
    expect(T.load(run(now, { avgHr: 175 }), h)).toBeGreaterThan(1.7 * T.load(run(now, { avgHr: 140 }), h));
  });
});

describe("pace at equal heart rate", () => {
  it("is the pace itself at the reference, and corrects around it", () => {
    expect(T.paceAtReference(run(now, { avgHr: 150 }), h)).toBeCloseTo(360);
    expect(T.paceAtReference(run(now, { avgHr: 140 }), h)).toBeCloseTo(324);
    expect(T.paceAtReference(run(now, { laps: threeByTwo }), h)).toBeNull();
    expect(T.paceAtReference(run(now, { elevationM: 200 }), h)).toBeNull();
    expect(T.paceAtReference(run(now, { avgHr: null }), h)).toBeNull();
  });
  it("compares the last 4 weeks with the 6 before, and stays silent without enough runs", () => {
    const list = [2, 9, 16].map((d) => run(ago(d), { avgHr: 150, durationS: 2800, paceSecKm: 350 })).concat([30, 40, 50].map((d) => run(ago(d), { avgHr: 150, temperatureC: 18 })));
    expect(T.paceTrend(list, h, now)).toMatchObject({ now: 350, before: 360, diff: -10, tempDiff: -8 });
    expect(T.paceTrend(list.slice(0, 5), h, now)).toMatchObject({ before: null, diff: null });
  });
});

describe("volume", () => {
  it("compares the month with last month on the same day", () => {
    const list = [run(new Date(2026, 11, 2)), run(new Date(2026, 11, 20)), run(new Date(2026, 10, 3)), run(new Date(2026, 10, 23, 20)), run(new Date(2026, 10, 28)), run(new Date(2026, 9, 28))];
    const m = T.monthComparison(list, h, now);
    expect([m.current.sessions, m.previousToDate.sessions, m.previous.sessions]).toEqual([2, 2, 3]);
    expect(m.previous.km).toBe(24);
  });
  it("on the 31st, compares with the whole of a shorter month", () => {
    const m = T.monthComparison([run(new Date(2026, 10, 30, 20)), run(new Date(2026, 11, 1, 9))], h, new Date(2026, 11, 31, 22));
    expect([m.current.sessions, m.previousToDate.sessions]).toEqual([1, 1]);
  });
  it("tells a real overload from a return after a break", () => {
    const steady = [1, 3, 5, 8, 10, 12, 15, 17, 19, 22, 24, 26].map((d) => run(ago(d)));
    expect(T.loadBalance(steady, h, now)!.state).toBe("ok");
    const comeback = [0, 1, 2, 3].map((d) => run(ago(d, 9))).concat([30, 31, 32, 33, 34, 35].map((d) => run(ago(d))));
    expect(T.loadBalance(comeback, h, now)!.state).toBe("high");
    const spike = [0, 1, 2, 3, 4, 5].map((d) => run(ago(d, 9), { durationS: 5400, distanceM: 14_000 })).concat([10, 17, 24, 31, 38].map((d) => run(ago(d))));
    expect(T.loadBalance(spike, h, now)!.state).toBe("risk");
  });
});

describe("race times", () => {
  const race = run(ago(38), { tags: ["Race"], distanceM: 10_010, durationS: 2480, description: "Officiel : 42:10 (la montre est optimiste)", best: { "5k": 1220, "10k": 2478 } });
  it("prefers the official time written in the description to the watch", () => {
    expect(T.officialTime("Temps officiel 1h38:20")).toBe(5900);
    expect(T.officialTime("Superbe 20:30")).toBeNull();
    const bests = T.recentBests([race], null, now);
    expect(bests).toEqual([expect.objectContaining({ distance: "10k", s: 2530, official: true })]);
    expect(T.predict(bests, 21_097.5)!.s).toBeCloseTo(5582, -1);
  });
});

describe("links with health", () => {
  it("shows a gap only when it is clear, and waits for enough data", () => {
    expect(T.compareGroups([1, 2, 3], [1, 2, 3, 4])).toBeNull();
    expect(T.compareGroups([1, 2, 1, 2], [9, 10, 9, 10])!.clear).toBe(true);
    expect(T.compareGroups([1, 9, 4, 6], [2, 8, 5, 6])!.clear).toBe(false);
    expect(T.compareGroups([1, 1, 1, 1.1], [2, 2, 2, 2.1], 5)!.clear).toBe(false);
  });
  it("matches a run with the night before it", () => {
    const list = Array.from({ length: 16 }, (_, i) => run(ago(i * 2), { avgHr: 150, durationS: i % 2 ? 2960 : 2800 }));
    const nights = Array.from({ length: 16 }, (_, i) => day(i * 2, i % 2 ? 360 : 470, 50));
    const { sleepOnPace } = T.healthLinks(list, nights, h);
    expect(sleepOnPace).toMatchObject({ nA: 8, nB: 8, clear: true });
    expect(sleepOnPace!.diff).toBeLessThan(-10);
  });
  it("advises from last night, resting heart rate and yesterday", () => {
    const past = Array.from({ length: 14 }, (_, i) => day(i + 1, 450, 50));
    expect(T.readiness([], [day(0, 460, 50), ...past], h, now)!.level).toBe("go");
    expect(T.readiness([], [day(0, 330, 50), ...past], h, now)!.level).toBe("easy");
    expect(T.readiness([run(ago(1), { laps: threeByTwo })], [day(0, 330, 56), ...past], h, now)!.level).toBe("rest");
    expect(T.readiness([], past, h, now)).toBeNull();
  });
});

describe("one session", () => {
  it("says when the repetitions fade", () => {
    const texts = T.findings(run(now, { laps: threeByTwo }), [], [], h).map((f) => f.text);
    expect(texts[0]).toMatch(/13 s\/km plus lent.*4:08 → 4:21/);
  });
  it("compares with sessions of the same kind and size", () => {
    const a = run(now, { laps: threeByTwo });
    const same = run(ago(30), { laps: threeByTwo });
    const short = run(ago(20), { laps: [lap(1000, 340), ...Array.from({ length: 6 }, () => [lap(400, 84), lap(200, 90)]).flat(), lap(1000, 340)] });
    expect(T.similarSessions(a, [a, short, same, run(ago(5))], h)).toEqual([same]);
  });
  it("measures the heart's recovery in the minute after a repetition", () => {
    const reps = T.repetitions(threeByTwo);
    const t = Array.from({ length: 400 }, (_, i) => i * 10);
    const hr = t.map((x) => (x <= reps[0].endS ? 180 : 150));
    expect(T.recoveries(reps, { t, hr, d: [], v: [], cad: [], alt: [] })[0]).toBe(30);
  });
});
