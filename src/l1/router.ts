import type { Deps } from "../bot/deps.ts";
import {
  changeTimezoneIntro,
  helpText,
  needsTimezoneIntro,
  startTextNewUser,
  startTextReturningUser,
} from "../bot/messages.ts";
import { DELETE_CALLBACK_PREFIX, handleDeferMessage } from "../defer/create.ts";
import { handleDeleteCallback, handleDeleteCommand } from "../defer/delete.ts";
import { handleListCommand } from "../defer/list.ts";
import { handleSnoozeCallback, SNOOZE_CALLBACK_PREFIX } from "../defer/snooze.ts";
import type { Update } from "../telegram/types.ts";
import { handleMyTimeCommand } from "../timezone/mytime.ts";
import { handleZoneCallback, sendZonePicker } from "../timezone/picker.ts";

export function splitCommand(text: string): { command: string; argument: string | undefined } {
  const [rawCommand = "", ...rest] = text.trim().replace(/^\//, "").split(/\s+/);
  const commandName = rawCommand.split("@", 1)[0] ?? "";
  return {
    command: `/${commandName.toLowerCase()}`,
    argument: rest.length > 0 ? rest.join(" ") : undefined,
  };
}

export async function routeUpdate(deps: Deps, update: Update): Promise<void> {
  const claimed = await deps.updates.claim(update.updateId, deps.now());
  if (!claimed) {
    deps.log.info("update.resent", { updateId: update.updateId });
    return;
  }

  const query = update.callbackQuery;
  if (query?.data) {
    if (query.message && query.message.chat.type !== "private") {
      return;
    }
    if (query.data.startsWith(SNOOZE_CALLBACK_PREFIX)) {
      await handleSnoozeCallback(deps, query, query.data.slice(SNOOZE_CALLBACK_PREFIX.length));
    } else if (query.data.startsWith(DELETE_CALLBACK_PREFIX)) {
      await handleDeleteCallback(deps, query, query.data.slice(DELETE_CALLBACK_PREFIX.length));
    } else {
      await handleZoneCallback(deps, query);
    }
    return;
  }

  const message = update.message;
  if (!message?.text || message.chat.type !== "private") {
    return;
  }

  const chatID = message.chat.id;
  const userID = message.from.id;
  const text = message.text;

  if (text.trimStart().startsWith("/")) {
    const { command, argument } = splitCommand(text);
    switch (command) {
      case "/start": {
        const user = await deps.users.get(userID);
        if (user) {
          await deps.telegram.sendMessage(chatID, startTextReturningUser);
        } else {
          await sendZonePicker(deps, chatID, startTextNewUser);
        }
        return;
      }
      case "/help":
        await deps.telegram.sendMessage(chatID, helpText);
        return;
      case "/changetimezone":
        await sendZonePicker(deps, chatID, changeTimezoneIntro);
        return;
      case "/list": {
        const user = await deps.users.get(userID);
        if (user) {
          await handleListCommand(deps, chatID, userID);
        } else {
          await sendZonePicker(deps, chatID, needsTimezoneIntro);
        }
        return;
      }
      case "/mytime": {
        const user = await deps.users.get(userID);
        if (user) {
          await handleMyTimeCommand(deps, chatID, user.timezone);
        } else {
          await sendZonePicker(deps, chatID, needsTimezoneIntro);
        }
        return;
      }
      case "/delete":
        await handleDeleteCommand(deps, chatID, userID, argument);
        return;
      default:
        await deps.telegram.sendMessage(chatID, helpText);
        return;
    }
  }

  const user = await deps.users.get(userID);
  if (!user) {
    await sendZonePicker(deps, chatID, needsTimezoneIntro);
    return;
  }
  await handleDeferMessage(deps, user, chatID, text, message.messageId);
}
