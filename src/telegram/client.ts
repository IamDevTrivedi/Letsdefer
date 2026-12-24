import { TELEGRAM_API_TIMEOUT_MS } from "../config/settings.ts";
import type { InlineKeyboard } from "./types.ts";

export type Telegram = {
  sendMessage(
    chatID: number,
    text: string,
    keyboard?: InlineKeyboard,
    replyToMessageID?: number,
  ): Promise<number>;
  editMessageText(
    chatID: number,
    messageID: number,
    text: string,
    keyboard?: InlineKeyboard,
  ): Promise<void>;
  answerCallbackQuery(callbackQueryID: string, text?: string): Promise<void>;
};

export class TelegramApiError extends Error {
  status: number;
  description: string;
  retryAfterSeconds?: number;

  constructor(status: number, description: string, retryAfterSeconds?: number) {
    super(description);
    this.name = "TelegramApiError";
    this.status = status;
    this.description = description;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds;
  }
}

type TelegramApiResponse = {
  ok?: boolean;
  result?: unknown;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
};

const toReplyMarkup = (keyboard: InlineKeyboard) => ({
  inline_keyboard: keyboard.map((row) =>
    row.map((button) => ({ text: button.text, callback_data: button.callbackData })),
  ),
});

export const callTelegramApi = async (
  botToken: string,
  method: string,
  payload: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> => {
  let response: Response;
  try {
    response = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TELEGRAM_API_TIMEOUT_MS),
    });
  } catch (error) {
    const description = error instanceof Error ? error.message : String(error);
    const reason =
      error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    throw new TelegramApiError(0, reason ? `${description}: ${reason}` : description);
  }

  const body = (await response.json().catch(() => undefined)) as TelegramApiResponse | undefined;
  if (!response.ok || !body?.ok) {
    const status = body?.error_code ?? response.status;
    const description = body?.description ?? (response.statusText || "Telegram API error");
    throw new TelegramApiError(status, description, body?.parameters?.retry_after);
  }

  return body.result;
};

export const createTelegramClient = (
  botToken: string,
  fetchImpl: typeof fetch = fetch,
): Telegram => ({
  async sendMessage(chatID, text, keyboard, replyToMessageID) {
    const payload = {
      chat_id: chatID,
      text,
      link_preview_options: { is_disabled: true },
      ...(keyboard !== undefined ? { reply_markup: toReplyMarkup(keyboard) } : {}),
      // Sent even if the message is gone: the reminder matters more than the reply.
      ...(replyToMessageID !== undefined
        ? {
            reply_parameters: {
              message_id: replyToMessageID,
              allow_sending_without_reply: true,
            },
          }
        : {}),
    };
    const result = (await callTelegramApi(botToken, "sendMessage", payload, fetchImpl)) as {
      message_id: number;
    };
    return result.message_id;
  },

  async editMessageText(chatID, messageID, text, keyboard) {
    const payload = {
      chat_id: chatID,
      message_id: messageID,
      text,
      ...(keyboard !== undefined ? { reply_markup: toReplyMarkup(keyboard) } : {}),
    };
    try {
      await callTelegramApi(botToken, "editMessageText", payload, fetchImpl);
    } catch (error) {
      if (
        error instanceof TelegramApiError &&
        error.status === 400 &&
        error.description.includes("message is not modified")
      ) {
        return;
      }
      throw error;
    }
  },

  async answerCallbackQuery(callbackQueryID, text) {
    const payload = {
      callback_query_id: callbackQueryID,
      ...(text !== undefined ? { text } : {}),
    };
    await callTelegramApi(botToken, "answerCallbackQuery", payload, fetchImpl);
  },
});
