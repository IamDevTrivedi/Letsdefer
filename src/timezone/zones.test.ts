import { describe, expect, it } from "vitest";
import { ZONES_PER_PAGE } from "../config/settings.ts";
import { getZonePage, listTimeZones } from "./zones.ts";

describe("listTimeZones", () => {
  it("returns the standard zones alphabetically under their modern names", () => {
    const zones = listTimeZones();
    expect(zones.length).toBeGreaterThanOrEqual(400);
    expect(zones).toContain("Asia/Kolkata");
    expect(zones).toContain("Europe/London");
    expect(zones).not.toContain("Asia/Calcutta");
    expect([...zones].sort()).toEqual(zones);
    expect(new Set(zones).size).toBe(zones.length);
  });

  it.each([
    ["Asia/Calcutta", "Asia/Kolkata"],
    ["Asia/Saigon", "Asia/Ho_Chi_Minh"],
    ["Europe/Kiev", "Europe/Kyiv"],
  ])("shows %s as %s, which keeps the same clock", (legacy, modern) => {
    expect(listTimeZones()).toContain(modern);
    const noon = Temporal.PlainDateTime.from({ year: 2026, month: 6, day: 15, hour: 12 });
    expect(noon.toZonedDateTime(modern).epochMilliseconds).toBe(
      noon.toZonedDateTime(legacy).epochMilliseconds,
    );
  });
});

describe("getZonePage", () => {
  const many = Array.from({ length: ZONES_PER_PAGE + 1 }, (_, index) => `zone-${index}`);

  it("cuts a list into full pages and one remainder page", () => {
    expect(getZonePage(0, many)).toEqual({
      pageIndex: 0,
      pageCount: 2,
      zoneNames: many.slice(0, ZONES_PER_PAGE),
    });
    expect(getZonePage(1, many)).toEqual({
      pageIndex: 1,
      pageCount: 2,
      zoneNames: [many[ZONES_PER_PAGE]],
    });
    expect(getZonePage(2, many)).toBeUndefined();
  });

  it("answers undefined for a negative or fractional index", () => {
    expect(getZonePage(-1, many)).toBeUndefined();
    expect(getZonePage(0.5, many)).toBeUndefined();
  });

  it("pages the real list with ZONES_PER_PAGE zones on every page but the last", () => {
    const zones = listTimeZones();
    const pageCount = getZonePage(0, zones)?.pageCount ?? 0;
    const last = getZonePage(pageCount - 1, zones);
    expect(getZonePage(0, zones)?.zoneNames).toHaveLength(ZONES_PER_PAGE);
    expect(last?.zoneNames).toHaveLength(zones.length - (pageCount - 1) * ZONES_PER_PAGE);
  });
});
