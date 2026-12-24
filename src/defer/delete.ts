import type { Deps } from "../bot/deps.ts";
import {
  allDefersDeletedText,
  deferDeletedText,
  deferNotFoundText,
  deleteUsageText,
  noDefersToDeleteText,
} from "../bot/messages.ts";
import { deferIDFor } from "../shared/ids.ts";
import type { DeferRecord } from "../store/types.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { taskExcerpt, taskOf } from "./task.ts";

export type DeleteTarget = { kind: "all" } | { kind: "one"; number: number };

export function parseDeleteTarget(argument: string | undefined): DeleteTarget | undefined {
  const text = argument?.trim() ?? "";
  if (/^all$/i.test(text)) {
    return { kind: "all" };
  }
  const match = /^#?([1-9]\d*)$/.exec(text);
  return match === null ? undefined : { kind: "one", number: Number(match[1]) };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export async function deleteDefer(
  deps: Deps,
  telegramID: number,
  deferID: string,
): Promise<DeferRecord | undefined> {
  const record = await deps.defers.get(deferID);
  if (!record || record.telegramID !== telegramID) {
    return undefined;
  }

  const nowIso = new Date(deps.now()).toISOString();
  const updated = await deps.defers.setStatusIfPending(deferID, "DELETED", nowIso);
  if (!updated) {
    return undefined;
  }

  try {
    await deps.scheduler.cancel(deferID);
  } catch (error) {
    deps.log.warn("defer.cancel_failed", { deferID, error: errorName(error) });
  }

  return record;
}

export async function deleteAllDefers(deps: Deps, telegramID: number): Promise<DeferRecord[]> {
  // Side by side, not one after another: L1 has ten seconds for the whole update.
  const pending = await deps.defers.listPending(telegramID);
  const records = await Promise.all(
    pending.map((defer) => deleteDefer(deps, telegramID, defer.deferID)),
  );
  return records.filter((record) => record !== undefined);
}

export async function handleDeleteCommand(
  deps: Deps,
  chatID: number,
  telegramID: number,
  argument: string | undefined,
): Promise<void> {
  const target = parseDeleteTarget(argument);
  if (target === undefined) {
    await deps.telegram.sendMessage(chatID, deleteUsageText);
    return;
  }

  if (target.kind === "all") {
    const deleted = await deleteAllDefers(deps, telegramID);
    await deps.telegram.sendMessage(
      chatID,
      deleted.length === 0 ? noDefersToDeleteText : allDefersDeletedText(deleted.length),
    );
    return;
  }

  const deferID = deferIDFor(telegramID, target.number);
  const deleted = await deleteDefer(deps, telegramID, deferID);
  await deps.telegram.sendMessage(
    chatID,
    deleted ? deferDeletedText(taskExcerpt(taskOf(deleted))) : deferNotFoundText,
  );
}

export async function handleDeleteCallback(
  deps: Deps,
  query: CallbackQuery,
  deferID: string,
): Promise<void> {
  const deleted = await deleteDefer(deps, query.from.id, deferID);
  if (deleted) {
    const text = deferDeletedText(taskExcerpt(taskOf(deleted)));
    await deps.telegram.answerCallbackQuery(query.id, text);
    if (query.message) {
      await deps.telegram.editMessageText(query.message.chat.id, query.message.messageId, text);
    }
    return;
  }

  await deps.telegram.answerCallbackQuery(query.id, deferNotFoundText);
}
