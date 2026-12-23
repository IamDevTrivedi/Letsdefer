type LocalParts = {
  weekday: string;
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  dayPeriod: string;
};

const localParts = (
  epochMs: number,
  timeZone: string,
  names: { weekday: "short" | "long"; month: "short" | "long" },
): LocalParts => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: names.weekday,
    day: "numeric",
    month: names.month,
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  });
  const parts = new Map(formatter.formatToParts(epochMs).map((part) => [part.type, part.value]));
  return {
    weekday: parts.get("weekday") ?? "",
    day: parts.get("day") ?? "",
    month: parts.get("month") ?? "",
    year: parts.get("year") ?? "",
    hour: parts.get("hour") ?? "",
    minute: parts.get("minute") ?? "",
    dayPeriod: (parts.get("dayPeriod") ?? "").toUpperCase(),
  };
};

export const formatTimeOfDay = (hour: string, minute: string, dayPeriod: string): string =>
  minute === "00" ? `${hour} ${dayPeriod}` : `${hour}:${minute} ${dayPeriod}`;

export function formatLocal(epochMs: number, timeZone: string): string {
  const parts = localParts(epochMs, timeZone, { weekday: "short", month: "short" });
  const time = formatTimeOfDay(parts.hour, parts.minute, parts.dayPeriod);
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}, ${time}`;
}

const localDay = (epochMs: number, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone).toPlainDate();

export function describeWhen(epochMs: number, nowEpochMs: number, timeZone: string): string {
  const today = localDay(nowEpochMs, timeZone);
  const daysAhead = localDay(epochMs, timeZone).since(today).total({ unit: "day" });
  const parts = localParts(epochMs, timeZone, { weekday: "long", month: "short" });
  const time = formatTimeOfDay(parts.hour, parts.minute, parts.dayPeriod);

  if (daysAhead <= 0) return `today at ${time}`;
  if (daysAhead === 1) return `tomorrow at ${time}`;
  if (daysAhead < 7) return `${parts.weekday} at ${time}`;

  const dayMonth = `${parts.day} ${parts.month}`;
  const sameYear = parts.year === String(today.year);
  return sameYear ? `${dayMonth} at ${time}` : `${dayMonth} ${parts.year} at ${time}`;
}
