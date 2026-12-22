export function formatLocal(epochMs: number, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  });
  const parts = new Map(formatter.formatToParts(epochMs).map((part) => [part.type, part.value]));
  const weekday = parts.get("weekday") ?? "";
  const day = parts.get("day") ?? "";
  const month = parts.get("month") ?? "";
  const year = parts.get("year") ?? "";
  const hour = parts.get("hour") ?? "";
  const minute = parts.get("minute") ?? "";
  const dayPeriod = (parts.get("dayPeriod") ?? "").toUpperCase();
  return `${weekday} ${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod}`;
}
