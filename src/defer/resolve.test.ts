import { describe, expect, it } from "vitest";
import { type ParsedDefer, parseDeferMessage } from "./parser.ts";
import { resolveFireTime } from "./resolve.ts";

const ZONE = "Asia/Kolkata";
const NOW = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM IST

const parse = (text: string): ParsedDefer => {
  const result = parseDeferMessage(text);
  if (!result.ok) throw new Error(result.code);
  return result.parsed;
};
const fire = (text: string, now = NOW) => {
  const result = resolveFireTime(parse(text), ZONE, now);
  if (!result.ok) throw new Error(result.code);
  return result.fire;
};

describe("resolveFireTime", () => {
  it("fills in the current year in the user's zone and returns a UTC instant", () => {
    expect(resolveFireTime(parse("25 Dec 6:00pm call the bank"), ZONE, NOW)).toEqual({
      ok: true,
      fire: {
        epochMs: Date.parse("2026-12-25T12:30:00.000Z"),
        atExpressionTime: "2026-12-25T12:30:00",
      },
    });
  });

  it("treats 12am as midnight and 12pm as noon", () => {
    expect(fire("26 Dec 12:00am a").epochMs).toBe(Date.parse("2026-12-25T18:30:00.000Z"));
    expect(fire("26 Dec 12:00pm a").epochMs).toBe(Date.parse("2026-12-26T06:30:00.000Z"));
  });

  it("answers IMPOSSIBLE_DATE for a date the calendar does not have", () => {
    expect(resolveFireTime(parse("31 Feb 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "31 Feb 2026",
    });
    expect(resolveFireTime(parse("29 Feb 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "29 Feb 2026",
    });
    expect(resolveFireTime(parse("29 Feb 2027 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IMPOSSIBLE_DATE",
      dateLabel: "29 Feb 2027",
    });
  });

  it("accepts 29 Feb when the year in the user's zone is a leap year", () => {
    expect(
      resolveFireTime(parse("29 Feb 18:00 a"), ZONE, Date.parse("2028-01-02T10:00:00.000Z")),
    ).toMatchObject({ ok: true });
  });

  it("answers IN_PAST, and says so when next year would work for a year that was not typed", () => {
    expect(resolveFireTime(parse("21 Dec 18:00 a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Mon 21 Dec 2026, 6:00 PM",
      yearWasImplicit: true,
      nextYearWouldWork: true,
    });
    expect(resolveFireTime(parse("21 Dec 2026 18:00 a"), ZONE, NOW)).toMatchObject({
      ok: false,
      code: "IN_PAST",
      yearWasImplicit: false,
    });
  });

  it("accepts a time exactly MIN_LEAD_MS ahead and answers TOO_SOON one millisecond closer", () => {
    expect(
      resolveFireTime(parse("22 Dec 6:00pm a"), ZONE, Date.parse("2026-12-22T12:28:00.000Z")),
    ).toMatchObject({ ok: true });
    expect(
      resolveFireTime(parse("22 Dec 6:00pm a"), ZONE, Date.parse("2026-12-22T12:28:00.001Z")),
    ).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 6:00 PM",
    });
  });

  it("accepts a time exactly MAX_HORIZON_MS ahead and answers TOO_FAR beyond it", () => {
    expect(resolveFireTime(parse("22 Dec 2027 3:30pm a"), ZONE, NOW)).toMatchObject({ ok: true });
    expect(resolveFireTime(parse("22 Dec 2028 6:00pm a"), ZONE, NOW)).toEqual({
      ok: false,
      code: "TOO_FAR",
      localLabel: "Fri 22 Dec 2028, 6:00 PM",
    });
  });
});
