import type { ParsedComponents } from "chrono-node";
import { casual } from "chrono-node/en";
import { MIN_LEAD_MS } from "../config/settings.ts";
import { offsetMinutesIn, type WallTime, wallTimeToEpochMs } from "../timezone/convert.ts";

export type ParsedDefer =
  | { kind: "wall"; wall: WallTime; task: string }
  | { kind: "instant"; epochMs: number; task: string };

export type ParseResult =
  { ok: true; parsed: ParsedDefer } | { ok: false; code: "NO_DATE" | "NO_TASK" | "RECURRING" };

// The tag chrono puts on a result it counted off the clock ("in 30 minutes").
const COUNTED_TIME_TAG = "result/relativeDateAndTime";
// The words that stand for an hour of their own: 6 AM, 3 PM, 8 PM and 10 PM in that order.
const TIME_OF_DAY_TAGS = [
  "casualReference/morning",
  "casualReference/afternoon",
  "casualReference/evening",
  "casualReference/tonight",
];
const DATE_PARTS = ["year", "month", "day", "weekday"] as const;

const LEADS_WITH_PREPOSITION =
  /^(?:at|on|by|in|of|from|around|about|after|before|starting|within)\b/i;
const TRAILING_CONNECTOR =
  /[\s:,;.-]*(?:\b(?:at|on|by|in|of|from|around|about|after|before|starting|within)\b[\s:;.,-]*)?(?:\bthe\b[\s:;.,-]*)?$/i;
const REMIND_ME = /^(?:please\s+|kindly\s+)?remind\s+me\b[\s:,-]*(?:to|about|that)?[\s:,-]*/i;
const ONES = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth";
const DAY_ORDINAL = [
  `(?:[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)`,
  ONES,
  "tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth",
  "eighteenth|nineteenth|twentieth|thirtieth",
  `(?:twenty|thirty)[- ](?:${ONES})`,
].join("|");
// Chrono reads no day on its own ("the 24th", "the first of next month"). Moving such a defer to another day would be worse than refusing it.
const UNREAD_DAY = new RegExp(
  `\\b(?:on|by|before|after|until)\\s+(?:the\\s+)?(?:${DAY_ORDINAL})\\b`,
  "i",
);
const HAS_LEADING_ZERO = /(?<![:\d])0(?::\d|\d)/;
const CLOCK_RANGE = "\\d{1,2}(?::\\d{2})?\\s*(?:-|–|to)\\s*\\d{1,2}(?::\\d{2})?";
// Chrono reads "7-9 tonight" as "tonight" and keeps only the evening's own hour, so the range is refused instead.
const UNREAD_RANGE_BEFORE = new RegExp(`${CLOCK_RANGE}\\s*$`);
const UNREAD_RANGE_AFTER = new RegExp(`^\\s*${CLOCK_RANGE}\\b`);
const RECURRING_WORDS = "daily|weekly|monthly|hourly|fortnightly";
const PERIOD = "(?:day|week|month|year|night|morning|afternoon|evening|weekday|weekend)";
// Chrono reads "every day at 9am" as one time. One reminder where the user asked for many would be worse than a refusal.
const RECURRING_BEFORE = new RegExp(
  [
    `^\\s*(?:${RECURRING_WORDS})\\b`,
    `\\b(?:every|each)(?:\\s+(?:other\\s+)?${PERIOD})?[\\s:;.,-]*$`,
    `\\b(?:${RECURRING_WORDS}|once|twice|\\d+\\s*times?)[\\s:;.,-]*$`,
  ].join("|"),
  "i",
);
const RECURRING_AFTER = new RegExp(
  `^\\s*(?:(?:every|each)\\s+${PERIOD}|${RECURRING_WORDS})\\b`,
  "i",
);

// Chrono reads "today" off the clock it is given, so it is given the user's wall clock as if it were the server's.
const clockShiftMs = (nowEpochMs: number, timeZone: string): number =>
  (offsetMinutesIn(timeZone, nowEpochMs) + new Date(nowEpochMs).getTimezoneOffset()) * 60_000;

function part(start: ParsedComponents, name: keyof WallTime): number {
  const value = start.get(name);
  if (value === null) throw new RangeError(`Chrono left ${name} open`);
  return value;
}

const namesATimeOfDay = (start: ParsedComponents): boolean =>
  TIME_OF_DAY_TAGS.some((tag) => start.tags().has(tag));

// "At 5" at 3:30 PM means 5 PM today. Chrono reads 5 AM and moves it to tomorrow.
function bareHourWall(
  wall: WallTime,
  start: ParsedComponents,
  matched: string,
  nowEpochMs: number,
  timeZone: string,
): WallTime {
  const saysWhichHalfOfDay =
    namesATimeOfDay(start) || start.isCertain("meridiem") || HAS_LEADING_ZERO.test(matched);
  const hasDate = DATE_PARTS.some((name) => start.isCertain(name));
  if (saysWhichHalfOfDay || hasDate) {
    return wall;
  }

  const now = Temporal.Instant.fromEpochMilliseconds(nowEpochMs).toZonedDateTimeISO(timeZone);
  if (wall.year === now.year && wall.month === now.month && wall.day === now.day) return wall;

  const otherHalfOfToday: WallTime = {
    year: now.year,
    month: now.month,
    day: now.day,
    hour: (wall.hour + 12) % 24,
    minute: wall.minute,
  };
  return wallTimeToEpochMs(otherHalfOfToday, timeZone) - nowEpochMs >= MIN_LEAD_MS
    ? otherHalfOfToday
    : wall;
}

function taskFrom(before: string, after: string, matched: string): string {
  const head = LEADS_WITH_PREPOSITION.test(matched)
    ? before.trimEnd()
    : before.replace(TRAILING_CONNECTOR, "");
  const tail = after.replace(/^[\s:;.,-]+/, "");
  let task = [head, tail]
    .filter((piece) => piece !== "")
    .join(" ")
    .replace(REMIND_ME, "");
  if (head === "") task = task.replace(/^to\s+/i, "");
  return task.replace(/[.,;:]+$/, "").trim();
}

export function parseDeferMessage(text: string, nowEpochMs: number, timeZone: string): ParseResult {
  const shiftMs = clockShiftMs(nowEpochMs, timeZone);
  const result = casual.parse(text, new Date(nowEpochMs + shiftMs), { forwardDate: true })[0];
  if (!result) return { ok: false, code: "NO_DATE" };

  const before = text.slice(0, result.index);
  const after = text.slice(result.index + result.text.length);
  if (RECURRING_BEFORE.test(before) || RECURRING_AFTER.test(after)) {
    return { ok: false, code: "RECURRING" };
  }
  if (
    UNREAD_DAY.test(before) ||
    UNREAD_DAY.test(after) ||
    UNREAD_RANGE_BEFORE.test(before) ||
    UNREAD_RANGE_AFTER.test(after)
  ) {
    return { ok: false, code: "NO_DATE" };
  }

  const task = taskFrom(before, after, result.text);
  if (task === "") return { ok: false, code: "NO_TASK" };

  const start = result.start;
  if (start.tags().has(COUNTED_TIME_TAG)) {
    return {
      ok: true,
      parsed: { kind: "instant", epochMs: start.date().getTime() - shiftMs, task },
    };
  }

  const day = { year: part(start, "year"), month: part(start, "month"), day: part(start, "day") };
  // A day without a time means noon. Chrono alone means noon for "Tuesday" but the clock time it was given for "tomorrow".
  if (!start.isCertain("hour") && !namesATimeOfDay(start)) {
    return { ok: true, parsed: { kind: "wall", wall: { ...day, hour: 12, minute: 0 }, task } };
  }

  const wall: WallTime = { ...day, hour: part(start, "hour"), minute: part(start, "minute") };
  return {
    ok: true,
    parsed: {
      kind: "wall",
      // A range ("9-10am") takes its half of the day from its end, so its start needs no rule.
      wall: result.end ? wall : bareHourWall(wall, start, result.text, nowEpochMs, timeZone),
      task,
    },
  };
}
