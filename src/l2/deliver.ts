import type { Deps } from "../bot/deps.ts";
import { reminderText, snoozeButton } from "../bot/messages.ts";
import { SNOOZE_CALLBACK_PREFIX } from "../defer/snooze.ts";
import { taskOf } from "../defer/task.ts";
import { TelegramApiError } from "../telegram/client.ts";

export type DeliveryDeps = Pick<Deps, "telegram" | "defers" | "now" | "log">;

export type DeliveryOutcome = "sent" | "skipped" | "failed";

export async function deliverDefer(deps: DeliveryDeps, deferID: string): Promise<DeliveryOutcome> {
  const record = await deps.defers.get(deferID);
  if (record?.status !== "PENDING") {
    deps.log.info(
      "delivery.skipped",
      record ? { deferID, status: record.status } : { deferID, reason: "not_found" },
    );
    return "skipped";
  }

  try {
    await deps.telegram.sendMessage(
      record.telegramID,
      reminderText(taskOf(record)),
      [[{ text: snoozeButton, callbackData: `${SNOOZE_CALLBACK_PREFIX}${deferID}` }]],
      record.sourceMessageID,
    );
  } catch (error) {
    if (error instanceof TelegramApiError && error.status === 403) {
      const nowIso = new Date(deps.now()).toISOString();
      await deps.defers.setStatusIfPending(deferID, "FAILED", nowIso, "UNDELIVERABLE");
      deps.log.warn("delivery.undeliverable", {
        deferID,
        telegramID: record.telegramID,
        status: error.status,
      });
      return "failed";
    }
    throw error;
  }

  const nowIso = new Date(deps.now()).toISOString();
  await deps.defers.setStatusIfPending(deferID, "SENT", nowIso);
  return "sent";
}
