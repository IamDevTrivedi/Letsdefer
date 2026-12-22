import { SSMClient } from "@aws-sdk/client-ssm";
import { loadConfig } from "../config/env.ts";
import { createSecretProvider, loadSecrets } from "../config/secrets.ts";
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
const getSecrets = createSecretProvider(() => loadSecrets(config, ssm));

export async function handler(event: DeliveryEvent): Promise<void> {
  const secrets = await getSecrets();
  await deliverDefer(
    {
      telegram: createTelegramClient(secrets.botToken),
      defers,
      now: systemClock,
      log,
    },
    event.deferID,
  );
}
