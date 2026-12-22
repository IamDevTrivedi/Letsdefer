import { SSMClient } from "@aws-sdk/client-ssm";
import { loadSecrets } from "../src/config/secrets.ts";
import { registerBot } from "../src/telegram/register.ts";

const webhookUrl = process.env.L1_FUNCTION_URL;
if (!webhookUrl) {
  throw new Error("L1_FUNCTION_URL is required");
}

const secrets = await loadSecrets(
  {
    botTokenParameterName: "/letsdefer/bot-token",
    webhookSecretParameterName: "/letsdefer/webhook-secret",
  },
  new SSMClient({}),
);

await registerBot(secrets.botToken, webhookUrl, secrets.webhookSecret);
console.log(`Webhook registered: ${webhookUrl}`);
