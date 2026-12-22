export type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function wallTimeToEpochMs(wall: WallTime, timeZone: string): number {
  return Temporal.PlainDateTime.from(wall, { overflow: "reject" }).toZonedDateTime(timeZone)
    .epochMilliseconds;
}

export function currentYearIn(timeZone: string, nowEpochMs: number): number {
  return Temporal.Instant.fromEpochMilliseconds(nowEpochMs).toZonedDateTimeISO(timeZone).year;
}
