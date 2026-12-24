import { describe, expect, it } from "vitest";
import { offsetMinutesIn, wallTimeToEpochMs } from "./convert.ts";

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

describe("offsetMinutesIn", () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");

  it("gives the zone's offset from UTC in minutes, as it is at that moment", () => {
    expect(offsetMinutesIn("Asia/Kolkata", now)).toBe(330);
    expect(offsetMinutesIn("America/New_York", now)).toBe(-300);
    expect(offsetMinutesIn("America/New_York", Date.parse("2026-07-22T10:00:00.000Z"))).toBe(-240);
    expect(offsetMinutesIn("Pacific/Pago_Pago", now)).toBe(-660);
  });
});
