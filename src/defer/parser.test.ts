import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "./parser.ts";

describe("parseDeferMessage", () => {
  it("reads day, month, year, a 24-hour time and the task", () => {
    expect(parseDeferMessage("25 Dec 2026 18:00 call the bank")).toEqual({
      ok: true,
      parsed: {
        day: 25,
        month: 12,
        year: 2026,
        hour: 18,
        minute: 0,
        meridiem: null,
        task: "call the bank",
      },
    });
  });

  it("leaves the year null when it is omitted", () => {
    expect(parseDeferMessage("25 Dec 18:00 call the bank")).toMatchObject({
      ok: true,
      parsed: { year: null },
    });
  });

  it("accepts a lowercase month and a 12-hour time, with or without a space", () => {
    expect(parseDeferMessage("25 dec 6:00pm call the bank")).toMatchObject({
      ok: true,
      parsed: { month: 12, hour: 6, minute: 0, meridiem: "pm" },
    });
    expect(parseDeferMessage("25 Dec 7:30 AM gym")).toMatchObject({
      ok: true,
      parsed: { hour: 7, minute: 30, meridiem: "am" },
    });
  });

  it("keeps a multi-line task", () => {
    expect(parseDeferMessage("25 Dec 18:00 call the bank\nask about fees")).toMatchObject({
      ok: true,
      parsed: { task: "call the bank\nask about fees" },
    });
  });

  it.each([
    "call the bank tomorrow",
    "2026-12-25 18:00 call the bank",
    "Dec 25 18:00 call the bank",
    "25 Xyz 18:00 call the bank",
    "25 Dec 25:00 call the bank",
    "25 Dec 18:75 call the bank",
    "25 Dec 0:00pm call the bank",
    "25 Dec 13:00am call the bank",
  ])("answers NO_DATE for %j", (text) => {
    expect(parseDeferMessage(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each(["25 Dec 18:00", "25 Dec 18:00   "])("answers NO_TASK for %j", (text) => {
    expect(parseDeferMessage(text)).toEqual({ ok: false, code: "NO_TASK" });
  });
});
