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

export function offsetMinutesIn(timeZone: string, epochMs: number): number {
  const local = Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone);
  return local.offsetNanoseconds / 60_000_000_000;
}
