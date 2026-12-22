import { SSMClient } from "@aws-sdk/client-ssm";
import { loadConfig } from "../config/env.ts";
import { createSecretProvider, loadBotToken } from "../config/secrets.ts";
import { systemClock } from "../shared/clock.ts";
import { createLogger } from "../shared/log.ts";
import { createDynamoDefers } from "../store/defers.ts";
import { createDocumentClient } from "../store/dynamo.ts";
import { createTelegramClient } from "../telegram/client.ts";
import { deliverDefer } from "./deliver.ts";

export type DeliveryEvent = { deferID: string };

const config = loadConfig();
const log = createLogger(config.logLevel);
const ssm = new SSMClient({});
const client = createDocumentClient();
const defers = createDynamoDefers({ client, tableName: config.tableName });
const getBotToken = createSecretProvider(() => loadBotToken(config.botTokenParameterName, ssm));

export async function handler(event: DeliveryEvent): Promise<void> {
  const botToken = await getBotToken();
  await deliverDefer(
    {
      telegram: createTelegramClient(botToken),
      defers,
      now: systemClock,
      log,
    },
    event.deferID,
  );
}
