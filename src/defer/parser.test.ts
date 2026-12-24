import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "./parser.ts";

const KOLKATA = "Asia/Kolkata";
// 3:30 PM on Tuesday 22 December in Kolkata; 10:00 in UTC.
const NOW = Date.parse("2026-12-22T10:00:00.000Z");

const read = (text: string, now = NOW, timeZone = KOLKATA) =>
  parseDeferMessage(text, now, timeZone);
const wall = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  task: string,
) => ({
  ok: true,
  parsed: { kind: "wall", wall: { year, month, day, hour, minute }, task },
});
const counted = (epochMs: number, task: string) => ({
  ok: true,
  parsed: { kind: "instant", epochMs, task },
});

describe("parseDeferMessage", () => {
  it("reads the time out of a sentence and leaves the task", () => {
    expect(read("Remind me to Sleep at 11pm today.")).toEqual(wall(2026, 12, 22, 23, 0, "Sleep"));
  });

  it.each([
    ["25 Dec 6:00pm call the bank", 2026, 12, 25, 18, 0, "call the bank"],
    ["25 Dec 2026 18:00 pay the rent", 2026, 12, 25, 18, 0, "pay the rent"],
    ["25 dec 6:00pm call the bank", 2026, 12, 25, 18, 0, "call the bank"],
    ["25 Dec 7:30 AM gym", 2026, 12, 25, 7, 30, "gym"],
  ])(
    "still reads the format it used to require: %j",
    (text, year, month, day, hour, minute, task) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, task));
    },
  );

  it.each([
    ["Call the bank tomorrow at 6pm", 2026, 12, 23, 18, 0, "Call the bank"],
    ["Remind me on 3 Jan at 9:30am to renew my passport", 2027, 1, 3, 9, 30, "renew my passport"],
    ["Pay rent on the 1st of January at 9am", 2027, 1, 1, 9, 0, "Pay rent"],
    ["Dentist next friday 9am", 2027, 1, 1, 9, 0, "Dentist"],
    ["Meeting monday", 2026, 12, 28, 12, 0, "Meeting"],
    ["tonight take out the trash", 2026, 12, 22, 22, 0, "take out the trash"],
    ["Submit taxes by April 15", 2027, 4, 15, 12, 0, "Submit taxes"],
    ["Pay rent end of month", 2026, 12, 31, 12, 0, "Pay rent"],
  ])(
    "reads relative days, weekdays and named months: %j",
    (text, year, month, day, hour, minute, task) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, task));
    },
  );

  it.each([
    ["Renew passport 25/12/2026", 2026, 12, 25, 12, 0],
    ["Renew passport 12/25/2026 6pm", 2026, 12, 25, 18, 0],
    ["Renew passport 2026-12-25T18:00", 2026, 12, 25, 18, 0],
    ["Renew passport 03/01/2027", 2027, 3, 1, 12, 0],
  ])(
    "reads dates written with digits, month first when both fit: %j",
    (text, year, month, day, hour, minute) => {
      expect(read(text)).toEqual(wall(year, month, day, hour, minute, "Renew passport"));
    },
  );

  it("counts minutes and hours as real time, from now", () => {
    expect(read("Stand up and stretch in 30 minutes")).toEqual(
      counted(Date.parse("2026-12-22T10:30:00.000Z"), "Stand up and stretch"),
    );
    expect(read("Remind me in 10 minutes to check the oven")).toEqual(
      counted(Date.parse("2026-12-22T10:10:00.000Z"), "check the oven"),
    );
  });

  it("puts a day without a time at noon, however the day is written", () => {
    expect(read("next week standup")).toEqual(wall(2026, 12, 29, 12, 0, "standup"));
    expect(read("Renew my passport in 3 months")).toEqual(
      wall(2027, 3, 22, 12, 0, "Renew my passport"),
    );
    expect(read("Remind me tomorrow to call mom")).toEqual(wall(2026, 12, 23, 12, 0, "call mom"));
  });

  it("keeps the hour a part of the day stands for", () => {
    expect(read("tomorrow morning x")).toEqual(wall(2026, 12, 23, 6, 0, "x"));
    expect(read("tomorrow afternoon x")).toEqual(wall(2026, 12, 23, 15, 0, "x"));
    expect(read("tomorrow evening x")).toEqual(wall(2026, 12, 23, 20, 0, "x"));
  });

  it("reads a bare hour as the next time that hour comes", () => {
    expect(read("call me at 5")).toEqual(wall(2026, 12, 22, 17, 0, "call me"));
    expect(read("call me at 9")).toEqual(wall(2026, 12, 22, 21, 0, "call me"));
    expect(read("Call the bank at 5 to ask about fees")).toEqual(
      wall(2026, 12, 22, 17, 0, "Call the bank to ask about fees"),
    );
    expect(read("at 9:30 x")).toEqual(wall(2026, 12, 22, 21, 30, "x"));
    expect(read("5 o'clock x")).toEqual(wall(2026, 12, 22, 17, 0, "x"));
    expect(read("at 3 x")).toEqual(wall(2026, 12, 23, 3, 0, "x"));
  });

  it("takes the start of a time range as it is written", () => {
    expect(read("meeting 9-10am")).toEqual(wall(2026, 12, 23, 9, 0, "meeting"));
    expect(read("Lunch 1-2pm x")).toEqual(wall(2026, 12, 23, 13, 0, "Lunch x"));
    expect(read("meeting 11 to 12 x")).toEqual(wall(2026, 12, 23, 11, 0, "meeting x"));
    expect(read("Buy 2-3 batteries at 5pm")).toMatchObject({
      ok: true,
      parsed: { task: "Buy 2-3 batteries" },
    });
  });

  it("leaves a bare hour alone once the message says which half of the day it means", () => {
    expect(read("at 09:00 x")).toEqual(wall(2026, 12, 23, 9, 0, "x"));
    expect(read("at 00:30 x")).toEqual(wall(2026, 12, 23, 0, 30, "x"));
    expect(read("call me at 12")).toEqual(wall(2026, 12, 23, 12, 0, "call me"));
    expect(read("tomorrow at 7 x")).toEqual(wall(2026, 12, 23, 7, 0, "x"));
    expect(read("morning at 7 x", Date.parse("2026-12-22T02:30:00.000Z"))).toEqual(
      wall(2026, 12, 23, 7, 0, "x"),
    );
    expect(
      read("Remind me this evening to lock the door", Date.parse("2026-12-22T04:00:00.000Z")),
    ).toEqual(wall(2026, 12, 22, 20, 0, "lock the door"));
  });

  it("moves a time that has passed to tomorrow, but not when the message says today", () => {
    const lateEvening = Date.parse("2026-12-22T18:00:00.000Z"); // 11:30 PM in Kolkata
    expect(read("Remind me to sleep at 11pm", lateEvening)).toEqual(
      wall(2026, 12, 23, 23, 0, "sleep"),
    );
    expect(read("Remind me to sleep at 11pm today", lateEvening)).toEqual(
      wall(2026, 12, 22, 23, 0, "sleep"),
    );
  });

  it("goes by the user's calendar, not UTC's", () => {
    const pastMidnight = Date.parse("2026-12-22T18:45:00.000Z"); // 12:15 AM on Wednesday in Kolkata
    expect(read("tomorrow 9am standup", pastMidnight)).toEqual(wall(2026, 12, 24, 9, 0, "standup"));
    expect(read("monday standup", pastMidnight)).toEqual(wall(2026, 12, 28, 12, 0, "standup"));
    expect(read("today at 6pm x", pastMidnight)).toEqual(wall(2026, 12, 23, 18, 0, "x"));
    expect(read("Remind me to sleep at 11pm today", NOW, "Pacific/Kiritimati")).toEqual(
      wall(2026, 12, 23, 23, 0, "sleep"),
    );
  });

  it("counts real time across a clock change", () => {
    // 1:45 AM in New York on the night the clocks jump from 2 to 3.
    const beforeTheJump = Date.parse("2027-03-14T06:45:00.000Z");
    expect(read("in 30 minutes x", beforeTheJump, "America/New_York")).toEqual(
      counted(Date.parse("2027-03-14T07:15:00.000Z"), "x"),
    );
  });

  it.each([
    ["Remind me at 6pm to buy milk", "buy milk"],
    ["tomorrow 9am to call mom", "call mom"],
    ["Dentist, 3 Jan 9:30am", "Dentist"],
    ["6pm: call mom", "call mom"],
    ["Check in at 5pm", "Check in"],
    ["Pay rent in May", "Pay rent"],
    ["Please remind me about mom's birthday on the 3rd of March", "mom's birthday"],
    ["Remind me at 5pm about the 3pm meeting", "the 3pm meeting"],
  ])("leaves the task once the time and its connectors are removed: %j", (text, task) => {
    expect(read(text)).toMatchObject({ ok: true, parsed: { task } });
  });

  it("keeps every line of a task", () => {
    expect(read("25 Dec 18:00 call the bank\nask about fees")).toEqual(
      wall(2026, 12, 25, 18, 0, "call the bank\nask about fees"),
    );
  });

  it("uses the first time in the message and leaves the rest in the task", () => {
    expect(read("call mom on Friday at 5pm about the meeting on Monday")).toEqual(
      wall(2026, 12, 25, 17, 0, "call mom about the meeting on Monday"),
    );
  });

  it("reads every time in the user's zone, whatever abbreviation follows it", () => {
    expect(read("Submit the report Friday 5pm EST")).toEqual(
      wall(2026, 12, 25, 17, 0, "Submit the report"),
    );
  });

  it("accepts 29 February in a leap year", () => {
    expect(read("Feb 29 2028 18:00 x")).toEqual(wall(2028, 2, 29, 18, 0, "x"));
  });

  it.each([
    "call the bank",
    "christmas shopping",
    "buy 3 apples",
    "call 18001234567",
    "Meeting at 1800",
    "25:00 x",
    "12:60pm x",
    "13:00am x",
  ])("answers NO_DATE for %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each([
    "31 Feb 18:00 pay rent",
    "29 Feb 2027 18:00 x",
    "31 April 2027 9am x",
    "31/04/2027 9am x",
    "30 Feb 2028 9am x",
  ])("answers NO_DATE for a date the calendar does not have: %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it.each([
    "Pick up dry cleaning on the 24th at 9am",
    "Submit the report by the 15th 5pm",
    "Dentist appointment on the 2nd at 9",
    "Pay rent on the first of next month",
    "Pay rent on the twenty-first of next month",
    "Pay rent on the fifteenth at 9am",
  ])("answers NO_DATE rather than move a defer off a day it cannot read: %j", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "NO_DATE" });
  });

  it("refuses a time range it would drop rather than use the time next to it", () => {
    expect(read("Dinner 7-9 tonight")).toEqual({ ok: false, code: "NO_DATE" });
    expect(read("tonight 7-9 standup")).toEqual({ ok: false, code: "NO_DATE" });
  });

  it("still reads a day that comes with its month, and a birthday", () => {
    expect(read("Pay the deposit before the 3rd of March")).toEqual(
      wall(2027, 3, 3, 12, 0, "Pay the deposit"),
    );
    expect(read("Remind me to wish Riya a happy 21st tomorrow")).toEqual(
      wall(2026, 12, 23, 12, 0, "wish Riya a happy 21st"),
    );
    expect(read("Pay rent on the first of March at 9am")).toEqual(
      wall(2027, 3, 1, 9, 0, "Pay rent"),
    );
  });

  it.each([
    "Take pills every day at 9am",
    "every Monday standup",
    "Water plants every other day at 8am",
    "Remind me every friday at 5pm to send the report",
    "every 2 hours stretch",
    "Stand up every 30 minutes",
    "take pills each morning",
    "daily standup at 9",
    "weekly report friday",
    "Take pills at 9am every day",
    "brush teeth twice a day at 8pm",
    "Remind me daily at 9am to stretch",
  ])("answers RECURRING for %j: one reminder would not be what was asked", (text) => {
    expect(read(text)).toEqual({ ok: false, code: "RECURRING" });
  });

  it.each([
    [
      "Remind me tomorrow at 9am to water every plant on the balcony",
      "water every plant on the balcony",
    ],
    ["Pay the monthly rent tomorrow at 9am", "Pay the monthly rent"],
    ["Remind me at 5pm to call each of them", "call each of them"],
  ])("does not mistake %j for a recurring reminder", (text, task) => {
    expect(read(text)).toMatchObject({ ok: true, parsed: { task } });
  });

  it.each(["11pm", "Remind me tomorrow", "Remind me in May", "Remind me end of January"])(
    "answers NO_TASK for %j",
    (text) => {
      expect(read(text)).toEqual({ ok: false, code: "NO_TASK" });
    },
  );
});
