import type { Deps } from "../bot/deps.ts";
import {
  deferListItemText,
  listFooterText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS } from "../config/settings.ts";
import { deferLabel, deferNumber } from "../shared/ids.ts";
import { describeWhen } from "../timezone/format.ts";
import { taskExcerpt, taskOf } from "./task.ts";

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

  const nowEpochMs = deps.now();
  const shown = pending.slice(0, LIST_MAX_ITEMS);
  const lines = shown.map((defer) =>
    deferListItemText(
      deferLabel(defer.deferID),
      taskExcerpt(taskOf(defer)),
      describeWhen(defer.fireAt, nowEpochMs, defer.timezone),
    ),
  );

  const remaining = pending.length - shown.length;
  await deps.telegram.sendMessage(
    chatID,
    [
      listHeaderText,
      lines.join("\n"),
      ...(remaining > 0 ? [moreDefersText(remaining)] : []),
      listFooterText(deferNumber(shown[0]?.deferID ?? "")),
    ].join("\n\n"),
  );
}
