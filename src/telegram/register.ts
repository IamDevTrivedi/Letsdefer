import { callTelegramApi } from "./client.ts";

export const COMMANDS: { command: string; description: string }[] = [
  { command: "start", description: "Introduction and the message format" },
  { command: "help", description: "How to write a defer" },
  { command: "list", description: "Your pending defers, soonest first" },
  { command: "changetimezone", description: "Change your time zone" },
  { command: "delete", description: "Delete a defer by its ID" },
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
