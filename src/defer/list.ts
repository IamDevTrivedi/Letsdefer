import type { Deps } from "../bot/deps.ts";
import {
  deferListItemText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS, LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { formatLocal } from "../timezone/format.ts";
import { parseDeferMessage } from "./parser.ts";

export function taskExcerpt(message: string): string {
  const parsed = parseDeferMessage(message);
  const raw = parsed.ok ? parsed.parsed.task : message;
  const firstLine = raw.split(/\r?\n/, 1)[0] ?? "";
  const normalized = firstLine.replace(/\s+/g, " ").trim();
  if (normalized.length > LIST_TASK_MAX_CHARS) {
    return `${normalized.slice(0, LIST_TASK_MAX_CHARS)}...`;
  }
  return normalized;
}

export async function handleListCommand(
  deps: Deps,
  chatID: number,
  telegramID: number,
): Promise<void> {
  const pending = await deps.defers.listPending(telegramID);
  if (pending.length === 0) {
    await deps.telegram.sendMessage(chatID, noPendingDefersText);
    return;
  }

  const shown = pending.slice(0, LIST_MAX_ITEMS);
  const parts = [
    listHeaderText,
    ...shown.map((defer) =>
      deferListItemText(
        formatLocal(defer.fireAt, defer.timezone),
        taskExcerpt(defer.message),
        defer.deferID,
      ),
    ),
  ];

  const remaining = pending.length - shown.length;
  if (remaining > 0) {
    parts.push(moreDefersText(remaining));
  }

  await deps.telegram.sendMessage(chatID, parts.join("\n\n"));
}
