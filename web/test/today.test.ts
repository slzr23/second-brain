import { describe, expect, it } from "vitest";
import type { Entry } from "../src/data/types";
import { noteToReread } from "../src/tabs/Today";
import { parseHash } from "../src/lib/route";

const entry = (id: string, daysAgo: number, now: Date): Entry => ({
  id,
  kind: "note",
  text: id,
  tags: [],
  createdAt: new Date(now.getTime() - daysAgo * 86_400_000),
});

describe("noteToReread", () => {
  const now = new Date(2026, 11, 26, 9, 0);
  it("is empty without entries", () => expect(noteToReread([], now)).toBeNull());
  it("only picks entries older than a week when there are some", () => {
    const entries = [entry("new", 1, now), entry("old", 30, now), entry("older", 90, now)];
    // Within the next five days "new" is still under a week old.
    for (let d = 0; d < 5; d++) {
      const picked = noteToReread(entries, new Date(now.getTime() + d * 86_400_000));
      expect(["old", "older"]).toContain(picked!.id);
    }
  });
  it("falls back to recent entries rather than showing nothing", () => {
    expect(noteToReread([entry("new", 1, now)], now)!.id).toBe("new");
  });
  it("stays the same all day", () => {
    const entries = [entry("a", 10, now), entry("b", 20, now), entry("c", 30, now)];
    const morning = noteToReread(entries, new Date(2026, 11, 26, 7, 0))!.id;
    expect(noteToReread(entries, new Date(2026, 11, 26, 22, 0))!.id).toBe(morning);
  });
});

describe("home route", () => {
  it("opens on Aujourd'hui, and keeps the other tabs", () => {
    expect(parseHash("").tab).toBe("aujourdhui");
    expect(parseHash("#nimporte").tab).toBe("aujourdhui");
    expect(parseHash("#sport/tendances")).toEqual({ tab: "sport", path: ["tendances"] });
  });
});
