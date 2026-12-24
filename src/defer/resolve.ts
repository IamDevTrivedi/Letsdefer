import { MAX_HORIZON_MS, MIN_LEAD_MS } from "../config/settings.ts";
import { atExpressionTime } from "../scheduling/atTime.ts";
import { wallTimeToEpochMs } from "../timezone/convert.ts";
import { formatLocal } from "../timezone/format.ts";
import type { ParsedDefer } from "./parser.ts";

export type ResolvedFireTime = {
  epochMs: number;
  atExpressionTime: string;
};

export type ResolveError =
  | { code: "IN_PAST"; localLabel: string }
  | { code: "TOO_SOON"; localLabel: string }
  | { code: "TOO_FAR"; localLabel: string };

export type ResolveResult = { ok: true; fire: ResolvedFireTime } | ({ ok: false } & ResolveError);

export function resolveFireTime(
  parsed: ParsedDefer,
  timeZone: string,
  nowEpochMs: number,
): ResolveResult {
  const epochMs =
    parsed.kind === "instant" ? parsed.epochMs : wallTimeToEpochMs(parsed.wall, timeZone);

  if (epochMs < nowEpochMs) {
    return { ok: false, code: "IN_PAST", localLabel: formatLocal(epochMs, timeZone) };
  }

  const aheadMs = epochMs - nowEpochMs;
  if (aheadMs < MIN_LEAD_MS) {
    return { ok: false, code: "TOO_SOON", localLabel: formatLocal(epochMs, timeZone) };
  }

  if (aheadMs > MAX_HORIZON_MS) {
    return { ok: false, code: "TOO_FAR", localLabel: formatLocal(epochMs, timeZone) };
  }

  return {
    ok: true,
    fire: { epochMs, atExpressionTime: atExpressionTime(epochMs) },
  };
}
