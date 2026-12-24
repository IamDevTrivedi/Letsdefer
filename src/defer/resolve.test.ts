import { describe, expect, it } from "vitest";
import { type ParsedDefer, parseDeferMessage } from "./parser.ts";
import { resolveFireTime } from "./resolve.ts";

const KOLKATA = "Asia/Kolkata";
const NOW = Date.parse("2026-12-22T10:00:00.000Z"); // 3:30 PM IST

const parse = (text: string, now = NOW, timeZone = KOLKATA): ParsedDefer => {
  const result = parseDeferMessage(text, now, timeZone);
  if (!result.ok) throw new Error(result.code);
  return result.parsed;
};
const fire = (text: string, now = NOW, timeZone = KOLKATA) => {
  const result = resolveFireTime(parse(text, now, timeZone), timeZone, now);
  if (!result.ok) throw new Error(result.code);
  return result.fire;
};

describe("resolveFireTime", () => {
  it("returns a UTC instant and the time the schedule needs", () => {
    expect(resolveFireTime(parse("25 Dec 6:00pm call the bank"), KOLKATA, NOW)).toEqual({
      ok: true,
      fire: {
        epochMs: Date.parse("2026-12-25T12:30:00.000Z"),
        atExpressionTime: "2026-12-25T12:30:00",
      },
    });
  });

  it("treats 12am as midnight and 12pm as noon", () => {
    expect(fire("26 Dec 12:00am task").epochMs).toBe(Date.parse("2026-12-25T18:30:00.000Z"));
    expect(fire("26 Dec 12:00pm task").epochMs).toBe(Date.parse("2026-12-26T06:30:00.000Z"));
  });

  it("moves a wall time inside a clock-change gap forward and picks the earlier of a repeated one", () => {
    const NEW_YORK = "America/New_York";
    expect(
      fire("tomorrow at 2:30am task", Date.parse("2027-03-13T15:00:00.000Z"), NEW_YORK).epochMs,
    ).toBe(Date.parse("2027-03-14T07:30:00.000Z"));
    expect(
      fire("tomorrow at 1:30am task", Date.parse("2027-11-06T15:00:00.000Z"), NEW_YORK).epochMs,
    ).toBe(Date.parse("2027-11-07T05:30:00.000Z"));
  });

  it("uses a counted time as it is, without converting it again", () => {
    expect(fire("in 30 minutes task").epochMs).toBe(Date.parse("2026-12-22T10:30:00.000Z"));
    expect(resolveFireTime(parse("5 minutes ago task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Tue 22 Dec 2026, 3:25 PM",
    });
  });

  it("moves a year-less date that has passed to next year", () => {
    expect(fire("21 Dec 18:00 call the bank").epochMs).toBe(Date.parse("2027-12-21T12:30:00.000Z"));
  });

  it("answers IN_PAST for a time that has passed, and names it", () => {
    expect(resolveFireTime(parse("yesterday 5pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Mon 21 Dec 2026, 5 PM",
    });
    expect(resolveFireTime(parse("31 Dec 2025 18:00 pay rent"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "IN_PAST",
      localLabel: "Wed 31 Dec 2025, 6 PM",
    });
    expect(
      resolveFireTime(
        parse("Remind me to sleep at 11pm today", Date.parse("2026-12-22T18:00:00.000Z")),
        KOLKATA,
        Date.parse("2026-12-22T18:00:00.000Z"),
      ),
    ).toEqual({ ok: false, code: "IN_PAST", localLabel: "Tue 22 Dec 2026, 11 PM" });
  });

  it("answers TOO_SOON for now, and for anything under MIN_LEAD_MS ahead", () => {
    expect(resolveFireTime(parse("Remind me now to call mom"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 3:30 PM",
    });
    // 3:32 PM is exactly MIN_LEAD_MS, two minutes, ahead of NOW.
    expect(fire("22 Dec 3:32pm task").epochMs).toBe(Date.parse("2026-12-22T10:02:00.000Z"));
    expect(resolveFireTime(parse("22 Dec 3:31pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_SOON",
      localLabel: "Tue 22 Dec 2026, 3:31 PM",
    });
  });

  it("accepts a time exactly MAX_HORIZON_MS ahead and answers TOO_FAR beyond it", () => {
    expect(fire("22 Dec 2027 3:30pm task")).toMatchObject({
      epochMs: Date.parse("2027-12-22T10:00:00.000Z"),
    });
    expect(resolveFireTime(parse("22 Dec 2028 6:00pm task"), KOLKATA, NOW)).toEqual({
      ok: false,
      code: "TOO_FAR",
      localLabel: "Fri 22 Dec 2028, 6 PM",
    });
  });
});
