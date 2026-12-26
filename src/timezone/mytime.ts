import type { Deps } from "../bot/deps.ts";

type WallClock = {
  date: string;
  time12: string;
  time24: string;
  offset: string;
};

const wallClock = (epochMs: number, timeZone: string): WallClock => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h12",
  });
  const parts = new Map(formatter.formatToParts(epochMs).map((part) => [part.type, part.value]));
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.get(type) ?? "";
  const minute = part("minute");
  const second = part("second");
  const dayPeriod = part("dayPeriod").toUpperCase();
  const hour24 = ((Number(part("hour")) % 12) + (dayPeriod === "PM" ? 12 : 0))
    .toString()
    .padStart(2, "0");
  const offset =
    Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone).offset;

  return {
    date: `${part("weekday")}, ${part("day")} ${part("month")} ${part("year")}`,
    time12: `${part("hour")}:${minute}:${second} ${dayPeriod}`,
    time24: `${hour24}:${minute}:${second}`,
    offset: `UTC${offset}`,
  };
};

const moment = (clock: WallClock): string => `${clock.date}, ${clock.time12} (${clock.time24})`;

export function formatMoment(epochMs: number, timeZone: string): string {
  return moment(wallClock(epochMs, timeZone));
}

export function mytimeText(nowEpochMs: number, timeZone: string): string {
  return [
    `Your time zone: ${timeZone} (${wallClock(nowEpochMs, timeZone).offset})`,
    "",
    "Now, in your time zone:",
    moment(wallClock(nowEpochMs, timeZone)),
    "",
    "The same moment in UTC:",
    moment(wallClock(nowEpochMs, "UTC")),
    "",
    "Wrong time zone? Change it with /changetimezone.",
  ].join("\n");
}

export async function handleMyTimeCommand(
  deps: Pick<Deps, "telegram" | "now">,
  chatID: number,
  timeZone: string,
): Promise<void> {
  await deps.telegram.sendMessage(chatID, mytimeText(deps.now(), timeZone));
}
