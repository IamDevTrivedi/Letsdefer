export type ParsedDefer = {
  day: number;
  month: number;
  year: number | null;
  hour: number;
  minute: number;
  meridiem: "am" | "pm" | null;
  task: string;
};

export type ParseResult =
  { ok: true; parsed: ParsedDefer } | { ok: false; code: "NO_DATE" | "NO_TASK" };

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_INDEX = new Map(MONTHS.map((name, index) => [name.toLowerCase(), index + 1]));

const DEFER_PATTERN =
  /^(\d{1,2})\s+([A-Za-z]{3})\s+(?:(\d{4})\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?(?:\s+([\s\S]+))?$/i;

export function monthAbbreviation(month: number): string {
  const abbr = MONTHS[month - 1];
  if (abbr === undefined) {
    throw new RangeError(`Invalid month: ${month}`);
  }
  return abbr;
}

export function parseDeferMessage(text: string): ParseResult {
  const match = DEFER_PATTERN.exec(text.trim());
  if (match === null) {
    return { ok: false, code: "NO_DATE" };
  }

  const [, dayStr, monthStr, yearStr, hourStr, minuteStr, meridiemStr, taskStr] = match;
  const month = MONTH_INDEX.get((monthStr ?? "").toLowerCase());
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  const lowerMeridiem = meridiemStr?.toLowerCase();
  const meridiem = lowerMeridiem === "am" || lowerMeridiem === "pm" ? lowerMeridiem : null;
  const validHour = meridiem === null ? hour >= 0 && hour <= 23 : hour >= 1 && hour <= 12;

  if (month === undefined || minute > 59 || !validHour) {
    return { ok: false, code: "NO_DATE" };
  }

  const task = taskStr?.trim() ?? "";
  if (task === "") {
    return { ok: false, code: "NO_TASK" };
  }

  return {
    ok: true,
    parsed: {
      day: Number(dayStr),
      month,
      year: yearStr === undefined ? null : Number(yearStr),
      hour,
      minute,
      meridiem,
      task,
    },
  };
}
