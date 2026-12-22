import { describe, expect, it } from "vitest";
import { currentYearIn, wallTimeToEpochMs } from "./convert.ts";

describe("wallTimeToEpochMs", () => {
  it("converts a wall time in a fixed-offset zone", () => {
    expect(
      wallTimeToEpochMs({ year: 2026, month: 12, day: 25, hour: 18, minute: 0 }, "Asia/Kolkata"),
    ).toBe(Date.parse("2026-12-25T12:30:00.000Z"));
  });

  it("moves a wall time inside a spring-forward gap forward", () => {
    // 29 Mar 2026 01:30 does not exist in London: clocks jump from 01:00 to 02:00
    expect(
      wallTimeToEpochMs({ year: 2026, month: 3, day: 29, hour: 1, minute: 30 }, "Europe/London"),
    ).toBe(Date.parse("2026-03-29T01:30:00.000Z"));
  });

  it("picks the earlier of two repeated wall times in a fall-back fold", () => {
    // 25 Oct 2026 01:30 happens twice in London: clocks go from 02:00 back to 01:00
    expect(
      wallTimeToEpochMs({ year: 2026, month: 10, day: 25, hour: 1, minute: 30 }, "Europe/London"),
    ).toBe(Date.parse("2026-10-25T00:30:00.000Z"));
  });

  it("throws RangeError for an impossible date and for an unknown zone", () => {
    expect(() =>
      wallTimeToEpochMs({ year: 2026, month: 2, day: 31, hour: 18, minute: 0 }, "Asia/Kolkata"),
    ).toThrow(RangeError);
    expect(() =>
      wallTimeToEpochMs(
        { year: 2026, month: 2, day: 28, hour: 18, minute: 0 },
        "Mars/Olympus_Mons",
      ),
    ).toThrow(RangeError);
  });
});

describe("currentYearIn", () => {
  const now = Date.parse("2025-12-31T20:00:00.000Z"); // already 2026 in Kolkata, still 2025 in Los Angeles

  it("uses the calendar year in the given zone", () => {
    expect(currentYearIn("Asia/Kolkata", now)).toBe(2026);
    expect(currentYearIn("America/Los_Angeles", now)).toBe(2025);
  });
});
