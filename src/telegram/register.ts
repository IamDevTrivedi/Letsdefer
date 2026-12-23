import { callTelegramApi } from "./client.ts";

export const COMMANDS: { command: string; description: string }[] = [
  { command: "start", description: "Say hello and see how it works" },
  { command: "help", description: "The message format and all commands" },
  { command: "list", description: "Your upcoming defers" },
  { command: "mytime", description: "Your current time and time zone" },
  { command: "changetimezone", description: "Change your time zone" },
  { command: "delete", description: "Remove one defer by number, or all of them" },
];

export async function registerBot(
  botToken: string,
  webhookUrl: string,
  webhookSecret: string,
  fetchImpl?: typeof fetch,
): Promise<void> {
  await callTelegramApi(
    botToken,
    "setWebhook",
    {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query"],
    },
    fetchImpl,
  );
  await callTelegramApi(botToken, "setMyCommands", { commands: COMMANDS }, fetchImpl);
}
