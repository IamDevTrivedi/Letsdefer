import { describe, expect, it } from "vitest";
import { describeWhen, formatLocal, formatTimeOfDay } from "./format.ts";

const KOLKATA = "Asia/Kolkata";
const TUESDAY = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM on Tuesday 22 December

describe("formatTimeOfDay", () => {
  it("leaves the minutes out on the hour and keeps them otherwise", () => {
    expect(formatTimeOfDay("6", "00", "PM")).toBe("6 PM");
    expect(formatTimeOfDay("6", "30", "PM")).toBe("6:30 PM");
  });
});

describe("formatLocal", () => {
  it("formats weekday, day, month, year and a 12-hour time in the given zone", () => {
    expect(formatLocal(Date.parse("2026-12-25T13:05:00.000Z"), KOLKATA)).toBe(
      "Fri 25 Dec 2026, 6:35 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T12:30:00.000Z"), KOLKATA)).toBe(
      "Fri 25 Dec 2026, 6 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T18:30:00.000Z"), KOLKATA)).toBe(
      "Sat 26 Dec 2026, 12 AM",
    );
  });
});

describe("describeWhen", () => {
  it.each([
    ["2026-12-22T13:00:00.000Z", "today at 6:30 PM"],
    ["2026-12-23T01:00:00.000Z", "tomorrow at 6:30 AM"],
    ["2026-12-24T13:00:00.000Z", "Thursday at 6:30 PM"],
    ["2026-12-28T13:00:00.000Z", "Monday at 6:30 PM"],
    ["2026-12-29T13:00:00.000Z", "29 Dec at 6:30 PM"],
    ["2027-01-02T04:00:00.000Z", "2 Jan 2027 at 9:30 AM"],
  ])("describes %s, seen from Tuesday, as %j", (instant, text) => {
    expect(describeWhen(Date.parse(instant), TUESDAY, KOLKATA)).toBe(text);
  });

  it("leaves the minutes out on the hour", () => {
    expect(describeWhen(Date.parse("2026-12-22T12:30:00.000Z"), TUESDAY, KOLKATA)).toBe(
      "today at 6 PM",
    );
  });

  it("counts days on the user's calendar, not UTC's", () => {
    // 1:30 AM on Wednesday 23 December in Kolkata is still Tuesday in UTC.
    const night = Date.parse("2026-12-22T20:00:00.000Z");
    // 8 AM that Wednesday in Kolkata is already Wednesday in UTC too.
    expect(describeWhen(Date.parse("2026-12-23T02:30:00.000Z"), night, KOLKATA)).toBe(
      "today at 8 AM",
    );
  });

  it("counts calendar days across a clock change", () => {
    // New York moves its clocks forward on the night of Sunday 14 March 2027,
    // so from noon Saturday to noon Monday are 47 hours, not 48.
    const saturday = Date.parse("2027-03-13T17:00:00.000Z");
    expect(describeWhen(Date.parse("2027-03-15T16:00:00.000Z"), saturday, "America/New_York")).toBe(
      "Monday at 12 PM",
    );
  });
});
