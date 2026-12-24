import { describe, expect, it, vi } from "vitest";
import { createTelegramClient, TelegramApiError } from "./client.ts";
import type { InlineKeyboard } from "./types.ts";

const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const apiError = (status: number, description: string, parameters?: { retry_after: number }) =>
  new Response(
    JSON.stringify({
      ok: false,
      error_code: status,
      description,
      ...(parameters ? { parameters } : {}),
    }),
    { status },
  );
const stubFetch = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
  return fetchImpl;
};
const keyboard: InlineKeyboard = [[{ text: "Delete this defer", callbackData: "del|abc" }]];
const bodyOf = (fetchImpl: ReturnType<typeof stubFetch>, call = 0) =>
  JSON.parse(fetchImpl.mock.calls[call][1]?.body as string);

describe("Telegram client", () => {
  it("sendMessage posts chat, text and no link preview, and returns the message id", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 42 }));
    const telegram = createTelegramClient("123:ABC", fetchImpl);
    expect(await telegram.sendMessage(99, "hello")).toBe(42);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api.telegram.org/bot123:ABC/sendMessage");
    expect(bodyOf(fetchImpl)).toEqual({
      chat_id: 99,
      text: "hello",
      link_preview_options: { is_disabled: true },
    });
    expect(fetchImpl.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("attaches the inline keyboard when one is given", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 43 }));
    await createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hello", keyboard);
    expect(bodyOf(fetchImpl).reply_markup).toEqual({
      inline_keyboard: [[{ text: "Delete this defer", callback_data: "del|abc" }]],
    });
  });

  it("sendMessage replies to a message when given its id, and still sends if that message is gone", async () => {
    const fetchImpl = stubFetch(ok({ message_id: 44 }));
    await createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hello", undefined, 4100);
    expect(bodyOf(fetchImpl).reply_parameters).toEqual({
      message_id: 4100,
      allow_sending_without_reply: true,
    });
  });

  it("editMessageText posts the chat, the message id, the text and the keyboard", async () => {
    const fetchImpl = stubFetch(ok(true));
    await createTelegramClient("123:ABC", fetchImpl).editMessageText(99, 7, "new text", []);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api.telegram.org/bot123:ABC/editMessageText");
    expect(bodyOf(fetchImpl)).toEqual({
      chat_id: 99,
      message_id: 7,
      text: "new text",
      reply_markup: { inline_keyboard: [] },
    });
  });

  it("answerCallbackQuery posts the callback id and the text", async () => {
    const fetchImpl = stubFetch(ok(true));
    await createTelegramClient("123:ABC", fetchImpl).answerCallbackQuery("cb-1", "Done");
    expect(bodyOf(fetchImpl)).toEqual({ callback_query_id: "cb-1", text: "Done" });
  });

  it("throws TelegramApiError with the API status and description", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(403, "Forbidden: bot was blocked by the user")),
    );
    const failure = await telegram.sendMessage(99, "hi").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TelegramApiError);
    expect(failure).toMatchObject({
      status: 403,
      description: "Forbidden: bot was blocked by the user",
    });
  });

  it("carries retry_after on a 429", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(429, "Too Many Requests: retry after 7", { retry_after: 7 })),
    );
    await expect(telegram.sendMessage(99, "hi")).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 7,
    });
  });

  it("wraps a transport failure as status 0", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error("ECONNRESET"));
    await expect(
      createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hi"),
    ).rejects.toMatchObject({
      status: 0,
      description: "ECONNRESET",
    });
  });

  it("names the reason when the connection itself fails", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(
        Object.assign(new TypeError("fetch failed"), { cause: new Error("read ECONNRESET") }),
      );
    await expect(
      createTelegramClient("123:ABC", fetchImpl).sendMessage(99, "hi"),
    ).rejects.toMatchObject({
      status: 0,
      description: "fetch failed: read ECONNRESET",
    });
  });

  it("treats 'message is not modified' as success when editing", async () => {
    const telegram = createTelegramClient(
      "123:ABC",
      stubFetch(apiError(400, "Bad Request: message is not modified")),
    );
    await expect(telegram.editMessageText(99, 7, "same text")).resolves.toBeUndefined();
  });
});
