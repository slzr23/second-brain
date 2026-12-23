import { describe, expect, it } from "vitest";
import { stravaActivity, toActivityDoc } from "../src/sport/activities";
import { readStreams, withoutEmpty } from "../src/sport/detail";

const t = Array.from({ length: 300 }, (_, i) => i * 10);
const payload = {
  id: "123",
  name: "Course à pied",
  sport: "Run",
  start: "2026-12-20T11:18:57",
  distanceM: 8000,
  movingS: 3000,
  temperatureC: 7.4,
  performance: {
    average_heartrate: 145.4,
    max_heartrate: 160,
    laps: [{ lap_number: 1, distance: 1000, moving_time: 370, elapsed_time: 380, avg_hr: 140.2, max_hr: 150, avg_cadence: 166.4 }],
    best_efforts: [{ type_value: "Fastest1k", value: 350 }, { type_value: "Fastest400", value: 130 }],
  },
  streams: { time: t, distance: t.map((x) => x * 2.7), velocity_smooth: t.map(() => 2.7), heart_rate: t.map((x) => (x < 1800 ? 140 : 147)), cadence: t.map(() => 166), altitude: t.map(() => 30) },
};

describe("a Strava activity with its detail", () => {
  const { id, data, streams } = toActivityDoc(stravaActivity.parse(payload));
  it("keeps laps, best efforts and time per heart rate", () => {
    expect(id).toBe("strava_123");
    expect(data).toMatchObject({ avgHr: 145, maxHr: 160, temperatureC: 7, laps: [{ m: 1000, s: 370, e: 380, hr: 140, max: 150, cad: 166 }], best: { "1k": 350 } });
    expect(data.hrHist).toEqual({ "140": 1790, "145": 1200 });
    expect(data.driftPct).toBeGreaterThan(3);
  });
  it("thins the curves out, keeping the end", () => {
    expect(streams!.t!.length).toBeLessThanOrEqual(241);
    expect(streams!.t!.at(-1)).toBe(2990);
    expect(readStreams({ time: [1, 2] })).toBeNull();
  });
  it("leaves the detail out of a plain summary, so nothing stored is erased", () => {
    const plain = toActivityDoc(stravaActivity.parse({ id: 1, sport: "Run", start: "2026-12-20T11:18:57" }));
    expect(plain.data).not.toHaveProperty("laps");
    expect(plain.data).not.toHaveProperty("temperatureC");
    expect(plain.streams).toBeNull();
    expect(withoutEmpty(plain.data)).not.toHaveProperty("avgHr");
    expect(withoutEmpty(plain.data)).toMatchObject({ sport: "Run", distanceM: 0 });
  });
});
