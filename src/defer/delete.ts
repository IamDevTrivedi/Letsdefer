import type { Deps } from "../bot/deps.ts";
import { deferDeletedText, deferNotFoundText, deleteUsageText } from "../bot/messages.ts";
import type { CallbackQuery } from "../telegram/types.ts";

export type DeleteOutcome = "deleted" | "notFound";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export async function deleteDefer(
  deps: Deps,
  telegramID: number,
  deferID: string,
): Promise<DeleteOutcome> {
  const record = await deps.defers.get(deferID);
  if (!record || record.telegramID !== telegramID) {
    return "notFound";
  }

  const nowIso = new Date(deps.now()).toISOString();
  const updated = await deps.defers.setStatusIfPending(deferID, "DELETED", nowIso);
  if (!updated) {
    return "notFound";
  }

  try {
    await deps.scheduler.cancel(deferID);
  } catch (error) {
    deps.log.warn("defer.cancel_failed", { deferID, error: errorName(error) });
  }

  return "deleted";
}

export async function handleDeleteCommand(
  deps: Deps,
  chatID: number,
  telegramID: number,
  argument: string | undefined,
): Promise<void> {
  const deferID = argument?.trim() ?? "";
  if (deferID === "") {
    await deps.telegram.sendMessage(chatID, deleteUsageText);
    return;
  }

  const outcome = await deleteDefer(deps, telegramID, deferID);
  await deps.telegram.sendMessage(
    chatID,
    outcome === "deleted" ? deferDeletedText(deferID) : deferNotFoundText,
  );
}

export async function handleDeleteCallback(
  deps: Deps,
  query: CallbackQuery,
  deferID: string,
): Promise<void> {
  const outcome = await deleteDefer(deps, query.from.id, deferID);
  if (outcome === "deleted") {
    const text = deferDeletedText(deferID);
    await deps.telegram.answerCallbackQuery(query.id, text);
    if (query.message) {
      await deps.telegram.editMessageText(query.message.chat.id, query.message.messageId, text);
    }
    return;
  }

  await deps.telegram.answerCallbackQuery(query.id, deferNotFoundText);
}
