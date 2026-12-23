import { describe, expect, it, vi } from "vitest";
import { TelegramApiError } from "./client.ts";
import { registerBot } from "./register.ts";

const WEBHOOK_URL = "https://abc123.lambda-url.ap-south-1.on.aws/";
const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const refused = () =>
  new Response(
    JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: bad webhook" }),
    { status: 400 },
  );
const stub = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const response of responses) fetchImpl.mockResolvedValueOnce(response);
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
});
