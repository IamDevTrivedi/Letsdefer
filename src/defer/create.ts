import type { Deps } from "../bot/deps.ts";
import {
  deferScheduledText,
  deleteThisDeferButton,
  inThePastText,
  noDateText,
  noTaskText,
  recurringText,
  scheduleFailedText,
  tooFarText,
  tooSoonText,
} from "../bot/messages.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import { deferIDFor, deferLabel } from "../shared/ids.ts";
import type { DeferRecord, UserRecord } from "../store/types.ts";
import { describeWhen } from "../timezone/format.ts";
import { parseDeferMessage } from "./parser.ts";
import { type ResolveError, resolveFireTime } from "./resolve.ts";
import { taskExcerpt } from "./task.ts";

export const DELETE_CALLBACK_PREFIX = "del|";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

function resolveErrorText(error: ResolveError): string {
  switch (error.code) {
    case "IN_PAST":
      return inThePastText(error.localLabel);
    case "TOO_SOON":
      return tooSoonText;
    case "TOO_FAR":
      return tooFarText;
  }
}

export async function handleDeferMessage(
  deps: Deps,
  user: UserRecord,
  chatID: number,
  text: string,
  sourceMessageID: number,
): Promise<void> {
  const nowEpochMs = deps.now();
  const parseResult = parseDeferMessage(text, nowEpochMs, user.timezone);
  if (!parseResult.ok) {
    await deps.telegram.sendMessage(
      chatID,
      parseResult.code === "NO_DATE"
        ? noDateText
        : parseResult.code === "RECURRING"
          ? recurringText
          : noTaskText,
    );
    return;
  }

  const resolved = resolveFireTime(parseResult.parsed, user.timezone, nowEpochMs);
  if (!resolved.ok) {
    await deps.telegram.sendMessage(chatID, resolveErrorText(resolved));
    return;
  }

  const number = await deps.users.nextDeferNumber(user.telegramID);
  const deferID = deferIDFor(user.telegramID, number);
  const nowIso = new Date(nowEpochMs).toISOString();
  const { epochMs: fireAt, atExpressionTime } = resolved.fire;
  const record: DeferRecord = {
    deferID,
    telegramID: user.telegramID,
    message: text,
    task: parseResult.parsed.task,
    sourceMessageID,
    fireAt,
    fireAtUtc: new Date(fireAt).toISOString(),
    status: "PENDING",
    timezone: user.timezone,
    createdAt: nowIso,
    updatedAt: nowIso,
    expireAt: fireAt / 1000 + RETENTION_SECONDS,
  };
  await deps.defers.create(record);

  try {
    await deps.scheduler.create(deferID, atExpressionTime);
  } catch (error) {
    deps.log.warn("defer.schedule_failed", { deferID, error: errorName(error) });
    try {
      await deps.defers.remove(deferID);
    } catch (removeError) {
      deps.log.error("defer.rollback_failed", { deferID, error: errorName(removeError) });
    }
    await deps.telegram.sendMessage(chatID, scheduleFailedText);
    return;
  }

  await deps.telegram.sendMessage(
    chatID,
    deferScheduledText(
      taskExcerpt(parseResult.parsed.task),
      describeWhen(fireAt, nowEpochMs, user.timezone),
      deferLabel(deferID),
    ),
    [[{ text: deleteThisDeferButton, callbackData: `${DELETE_CALLBACK_PREFIX}${deferID}` }]],
  );
  deps.log.info("defer.created", { deferID });
}
