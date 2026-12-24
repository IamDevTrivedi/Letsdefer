import { describe, expect, it, vi } from "vitest";
import { REGISTER_ATTEMPTS } from "../config/settings.ts";
import { TelegramApiError } from "./client.ts";
import { registerBot } from "./register.ts";

const WEBHOOK_URL = "https://abc123.lambda-url.ap-south-1.on.aws/";
const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const refused = () =>
  new Response(
    JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: bad webhook" }),
    { status: 400 },
  );
const lostConnection = () =>
  Object.assign(new TypeError("fetch failed"), { cause: new Error("read ECONNRESET") });
const rateLimited = (retryAfterSeconds: number) =>
  new Response(
    JSON.stringify({
      ok: false,
      error_code: 429,
      description: "Too Many Requests: retry after 7",
      parameters: { retry_after: retryAfterSeconds },
    }),
    { status: 429 },
  );
const telegramError = () => new Response("Internal Server Error", { status: 500 });
const stub = (...outcomes: (Response | Error)[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const outcome of outcomes) {
    if (outcome instanceof Error) fetchImpl.mockRejectedValueOnce(outcome);
    else fetchImpl.mockResolvedValueOnce(outcome);
  }
  return fetchImpl;
};
const requests = (fetchImpl: ReturnType<typeof stub>) =>
  fetchImpl.mock.calls.map(([url, init]) => [
    String(url).split("/").at(-1),
    JSON.parse(init?.body as string),
  ]);

describe("registerBot", () => {
  it("sets the webhook with the secret and only the update types L1 handles, then the command menu", async () => {
    const fetchImpl = stub(ok(true), ok(true));
    await registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl);
    expect(requests(fetchImpl)).toEqual([
      [
        "setWebhook",
        {
          url: WEBHOOK_URL,
          secret_token: "s3cret",
          allowed_updates: ["message", "callback_query"],
        },
      ],
      [
        "setMyCommands",
        {
          commands: [
            { command: "start", description: "Say hello and see how it works" },
            { command: "help", description: "The message format and all commands" },
            { command: "list", description: "Your upcoming defers" },
            { command: "mytime", description: "Your current time and time zone" },
            { command: "changetimezone", description: "Change your time zone" },
            { command: "delete", description: "Remove one defer by number, or all of them" },
          ],
        },
      ],
    ]);
  });

  it("stops when Telegram refuses the webhook", async () => {
    const fetchImpl = stub(refused());
    await expect(registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl)).rejects.toThrow(
      TelegramApiError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the webhook", [lostConnection(), ok(true), ok(true)]],
    ["the command menu", [ok(true), lostConnection(), ok(true)]],
    ["a rate limit", [rateLimited(1), ok(true), ok(true)]],
    ["an error on Telegram's side", [ok(true), telegramError(), ok(true)]],
  ])("tries again after %s fails, and only that call", async (_failure, outcomes) => {
    const fetchImpl = stub(...outcomes);
    await expect(
      registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl, 0),
    ).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("gives up after three lost connections and reports the reason", async () => {
    const fetchImpl = stub(lostConnection(), lostConnection(), lostConnection());
    await expect(registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl, 0)).rejects.toMatchObject(
      {
        status: 0,
        description: "fetch failed: read ECONNRESET",
      },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(REGISTER_ATTEMPTS);
  });

  it("waits two seconds before the second try and four before the third", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = stub(lostConnection(), lostConnection(), ok(true), ok(true));
      const registering = registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl);
      await vi.advanceTimersByTimeAsync(1999);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(3999);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      await expect(registering).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits as long as Telegram asks after a rate limit", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = stub(rateLimited(7), ok(true), ok(true));
      const registering = registerBot("123:ABC", WEBHOOK_URL, "s3cret", fetchImpl);
      await vi.advanceTimersByTimeAsync(6999);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(registering).resolves.toBeUndefined();
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
