import type { Deps } from "../bot/deps.ts";
import {
  reminderText,
  snoozedText,
  snoozeFailedText,
  snoozeUnavailableText,
} from "../bot/messages.ts";
import { SNOOZE_MS } from "../config/settings.ts";
import { atExpressionTime } from "../scheduling/atTime.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { describeWhen } from "../timezone/format.ts";
import { taskOf } from "./task.ts";

export const SNOOZE_CALLBACK_PREFIX = "snooze|";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export async function handleSnoozeCallback(
  deps: Deps,
  query: CallbackQuery,
  deferID: string,
): Promise<void> {
  const record = await deps.defers.get(deferID);
  const nowEpochMs = deps.now();
  if (!record || record.telegramID !== query.from.id) {
    await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
    return;
  }

  // A second press on a reminder that was just snoozed gets the same answer as the first.
  const snoozedAlready = record.status === "PENDING" && record.fireAt > nowEpochMs;
  if (!snoozedAlready && record.status !== "SENT") {
    await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
    return;
  }

  const fireAt = snoozedAlready ? record.fireAt : nowEpochMs + SNOOZE_MS;
  if (!snoozedAlready) {
    // The schedule is made first. If this press dies half way, the defer is still SENT and its button still works.
    try {
      await deps.scheduler.create(deferID, atExpressionTime(fireAt));
      const won = await deps.defers.rescheduleIfSent(
        deferID,
        fireAt,
        new Date(fireAt).toISOString(),
        new Date(nowEpochMs).toISOString(),
      );
      if (!won) {
        // Another press on the same reminder got in first, or the defer was deleted meanwhile.
        const current = await deps.defers.get(deferID);
        if (current?.status !== "PENDING") {
          await deps.scheduler.cancel(deferID);
          await deps.telegram.answerCallbackQuery(query.id, snoozeUnavailableText);
          return;
        }
      }
    } catch (error) {
      deps.log.warn("defer.snooze_failed", { deferID, error: errorName(error) });
      await deps.telegram.answerCallbackQuery(query.id, snoozeFailedText);
      return;
    }
    deps.log.info("defer.snoozed", { deferID });
  }

  await deps.telegram.answerCallbackQuery(
    query.id,
    snoozedText(describeWhen(fireAt, nowEpochMs, record.timezone)),
  );
  if (query.message) {
    // The next reminder arrives with a button of its own.
    await deps.telegram.editMessageText(
      query.message.chat.id,
      query.message.messageId,
      reminderText(taskOf(record)),
      [],
    );
  }
}
