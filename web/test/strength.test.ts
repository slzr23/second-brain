import { describe, expect, it } from "vitest";
import { drawing, EXERCISES, isStarting, SESSIONS, sessionOfTheDay, stepsOf, summarizeSets } from "../src/lib/strength";

const [matin, a, b] = SESSIONS;

describe("guided sessions", () => {
  it("propose Renfo A on Tuesday, B on Thursday, mobility otherwise", () => {
    expect([22, 24, 23].map((d) => sessionOfTheDay(new Date(2026, 11, d)).id)).toEqual(["a", "b", "matin"]);
  });
  it("list every set, side by side, resting once both sides are done", () => {
    const squats = stepsOf(a, false).filter((s) => s.exercise === "a2");
    expect(squats.map((s) => [s.set, s.side, s.restS])).toEqual([[1, "left", 0], [1, "right", 60], [2, "left", 0], [2, "right", 60], [3, "left", 0], [3, "right", 60]]);
    expect(stepsOf(b, false).at(-1)!.restS).toBe(0);
  });
  it("start with 2 sets for two weeks", () => {
    expect(isStarting(null)).toBe(true);
    expect(isStarting(new Date(2026, 11, 1), new Date(2026, 11, 20))).toBe(false);
    expect(Math.max(...stepsOf(a, true).map((s) => s.set))).toBe(2);
    expect(stepsOf(matin, true).slice(0, 7).map((s) => s.exercise)).toEqual(["m1", "m2", "m2", "m3", "m4", "m4", "m1"]);
  });
  it("draw and describe every exercise", () => {
    for (const e of Object.values(EXERCISES)) {
      expect(drawing(e)).not.toMatch(/undefined|NaN/);
      expect(e.steps.length).toBeGreaterThan(1);
      expect(!!e.reps !== !!e.holdS).toBe(true);
    }
  });
  it("sum up what was done", () => {
    const set = (side: "left" | "right", reps: number) => ({ exercise: "a2", side, reps, seconds: null, weightKg: 10 });
    expect(summarizeSets([set("left", 8), set("right", 8), set("left", 7), set("right", 6)])[0].text).toBe("2 × 6-8 par côté · 10 kg");
  });
});
