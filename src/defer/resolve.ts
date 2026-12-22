import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";
import { currentYearIn, wallTimeToEpochMs } from "../timezone/convert.ts";
import { formatLocal } from "../timezone/format.ts";
import { monthAbbreviation, type ParsedDefer } from "./parser.ts";

export type ResolvedFireTime = {
  epochMs: number;
  atExpressionTime: string;
};

export type ResolveError =
  | { code: "IMPOSSIBLE_DATE"; dateLabel: string }
  | {
      code: "IN_PAST";
      localLabel: string;
      yearWasImplicit: boolean;
      nextYearWouldWork: boolean;
    }
  | { code: "TOO_SOON"; localLabel: string }
  | { code: "TOO_FAR"; localLabel: string };

export type ResolveResult = { ok: true; fire: ResolvedFireTime } | ({ ok: false } & ResolveError);

export function resolveFireTime(
  parsed: ParsedDefer,
  timeZone: string,
  nowEpochMs: number,
): ResolveResult {
  const year = parsed.year ?? currentYearIn(timeZone, nowEpochMs);
  const hour24 =
    parsed.meridiem === null
      ? parsed.hour
      : (parsed.hour % 12) + (parsed.meridiem === "pm" ? 12 : 0);

  let epochMs: number;
  try {
    epochMs = wallTimeToEpochMs(
      { year, month: parsed.month, day: parsed.day, hour: hour24, minute: parsed.minute },
      timeZone,
    );
  } catch (error) {
    if (error instanceof RangeError) {
      return {
        ok: false,
        code: "IMPOSSIBLE_DATE",
        dateLabel: `${parsed.day} ${monthAbbreviation(parsed.month)} ${year}`,
      };
    }
    throw error;
  }

  if (epochMs <= nowEpochMs) {
    const yearWasImplicit = parsed.year === null;
    const nextYearWouldWork =
      yearWasImplicit && resolveFireTime({ ...parsed, year: year + 1 }, timeZone, nowEpochMs).ok;
    return {
      ok: false,
      code: "IN_PAST",
      localLabel: formatLocal(epochMs, timeZone),
      yearWasImplicit,
      nextYearWouldWork,
    };
  }

  if (epochMs - nowEpochMs < MIN_LEAD_MS) {
    return {
      ok: false,
      code: "TOO_SOON",
      localLabel: formatLocal(epochMs, timeZone),
    };
  }

  if (epochMs - nowEpochMs > MAX_HORIZON_MS) {
    return {
      ok: false,
      code: "TOO_FAR",
      localLabel: formatLocal(epochMs, timeZone),
    };
  }

  return {
    ok: true,
    fire: {
      epochMs,
      atExpressionTime: new Date(epochMs).toISOString().slice(0, 19),
    },
  };
}
