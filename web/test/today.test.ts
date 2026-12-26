import { describe, expect, it } from "vitest";
import { parseHash } from "../src/lib/route";

describe("home route", () => {
  it("opens on Aujourd'hui, and keeps the other tabs", () => {
    expect(parseHash("").tab).toBe("aujourdhui");
    expect(parseHash("#nimporte").tab).toBe("aujourdhui");
    expect(parseHash("#sport/tendances")).toEqual({ tab: "sport", path: ["tendances"] });
  });
});
