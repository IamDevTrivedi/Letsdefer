import { REGISTER_ATTEMPTS, REGISTER_RETRY_DELAY_MS } from "../config/settings.ts";
import { callTelegramApi, TelegramApiError } from "./client.ts";

export const COMMANDS: { command: string; description: string }[] = [
  { command: "start", description: "Say hello and see how it works" },
  { command: "help", description: "The message format and all commands" },
  { command: "list", description: "Your upcoming defers" },
  { command: "mytime", description: "Your current time and time zone" },
  { command: "changetimezone", description: "Change your time zone" },
  { command: "delete", description: "Remove one defer by number, or all of them" },
];

// The deploy runner reaches Telegram over the public internet, so a dropped call gets another try.
// Each call sets an absolute value, so repeating one is safe.
const worthAnotherTry = (error: unknown): error is TelegramApiError =>
  error instanceof TelegramApiError &&
  (error.status === 0 || error.status === 429 || error.status >= 500);

const waitFor = (error: TelegramApiError, attempt: number, retryDelayMs: number) =>
  new Promise<void>((resolve) => {
    const backoffMs = retryDelayMs * attempt;
    const askedMs = (error.retryAfterSeconds ?? 0) * 1000;
    setTimeout(resolve, Math.max(backoffMs, askedMs));
  });

const callUntilItLands = async (
  botToken: string,
  method: string,
  payload: unknown,
  fetchImpl: typeof fetch | undefined,
  retryDelayMs: number,
): Promise<void> => {
  for (let attempt = 1; attempt <= REGISTER_ATTEMPTS; attempt++) {
    try {
      await callTelegramApi(botToken, method, payload, fetchImpl);
      return;
    } catch (error) {
      if (attempt === REGISTER_ATTEMPTS || !worthAnotherTry(error)) throw error;
      await waitFor(error, attempt, retryDelayMs);
    }
  }
};

export async function registerBot(
  botToken: string,
  webhookUrl: string,
  webhookSecret: string,
  fetchImpl?: typeof fetch,
  retryDelayMs: number = REGISTER_RETRY_DELAY_MS,
): Promise<void> {
  await callUntilItLands(
    botToken,
    "setWebhook",
    {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query"],
    },
    fetchImpl,
    retryDelayMs,
  );
  await callUntilItLands(
    botToken,
    "setMyCommands",
    { commands: COMMANDS },
    fetchImpl,
    retryDelayMs,
  );
}
