import { describe, expect, it } from "vitest";
import { ingestPayload } from "../src/ingest/schema";
import { planId, withRoute } from "../src/sport/detail";
import { STRAVA_EXERCISE } from "../src/sport/exercises";
import { parisOffset, readUpload, strengthFile } from "../src/strava/file";

const start = new Date("2026-12-22T17:10:00Z");
const set = (exercise: string, extra = {}) => ({ exercise, side: null, reps: null, seconds: null, weightKg: null, ...extra });

describe("the file sent to Strava", () => {
  it("follows the strength training format", () => {
    const file = strengthFile(start, 2100.4, [set("a1", { reps: 4 }), set("a2", { reps: 8, weightKg: 12.5, side: "left", at: start.getTime() + 120_000 }), set("a5", { seconds: 20, at: start.getTime() + 5000 })]);
    expect(file).toMatchObject({ version: "1.0", start_time: "2026-12-22T17:10:00.000Z", utc_offset: 3600, elapsed_time: 2100 });
    expect(file.sets).toEqual([
      { exercise_type: "BOX_JUMP", repetitions: 4 },
      { exercise_type: "DUMBBELL_BULGARIAN_SPLIT_SQUATS", repetitions: 8, weight: 12.5, start_time: "2026-12-22T17:11:30.000Z" },
      // Never before the session itself.
      { exercise_type: "SL_COPENHAGEN_PLANK", duration: 20, start_time: "2026-12-22T17:10:00.000Z" },
    ]);
  });
  it("needs at least one known exercise", () => {
    expect(() => strengthFile(start, 60, [set("zzz")])).toThrow();
    expect(Object.values(STRAVA_EXERCISE).every((id) => /^[A-Z_]+$/.test(id))).toBe(true);
  });
  it("knows summer time", () => {
    expect(parisOffset(new Date("2026-07-01T10:00:00Z"))).toBe(7200);
  });
});

describe("Strava's answer", () => {
  it("is done, pending, a duplicate already recorded, or refused", () => {
    expect(readUpload({ activity_id: 42, error: null })).toEqual({ state: "done", activityId: "42" });
    expect(readUpload({ activity_id: null, error: null, status: "Your activity is still being processed." })).toEqual({ state: "pending" });
    expect(readUpload({ activity_id: null, error: "app_1.json duplicate of activity 987" })).toEqual({ state: "done", activityId: "987" });
    expect(readUpload({ activity_id: null, error: "app_1.json duplicate of <a href='/activities/987' target='_blank'>Renfo A</a>" })).toEqual({ state: "done", activityId: "987" });
    expect(readUpload({ activity_id: null, error: "The file is <b>malformed</b>." })).toEqual({ state: "failed", error: "The file is malformed." });
  });
});

describe("plan and route", () => {
  it("accepts a window of calendar events", () => {
    const plan = { type: "plan", from: "2026-12-16T00:00:00", to: "2027-01-13T00:00:00", events: [{ id: "abc@google.com", title: "Footing 40 min EF", start: "2026-12-24T11:00:00+01:00" }] };
    expect(ingestPayload.safeParse(plan).success).toBe(true);
    expect(ingestPayload.safeParse({ ...plan, events: [{ id: "x" }] }).success).toBe(false);
    expect(planId("abc@google.com/1")).toBe("abc_google_com_1");
  });
  it("keeps a route that comes without curves", () => {
    expect(withRoute(null, "_p~iF~ps|U")).toEqual({ poly: "_p~iF~ps|U" });
    expect(withRoute(null, null)).toBeNull();
  });
});
