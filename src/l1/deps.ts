import { SchedulerClient } from "@aws-sdk/client-scheduler";
import type { Deps } from "../bot/deps.ts";
import type { Config } from "../config/env.ts";
import { createEventBridgeDeferScheduler } from "../scheduling/scheduler.ts";
import { systemClock } from "../shared/clock.ts";
import type { Logger } from "../shared/log.ts";
import { createDynamoDefers } from "../store/defers.ts";
import { createDocumentClient } from "../store/dynamo.ts";
import { createDynamoUpdateLog } from "../store/updates.ts";
import { createDynamoUsers } from "../store/users.ts";
import { createTelegramClient } from "../telegram/client.ts";

export function buildL1Deps(config: Config, botToken: string, log: Logger): Deps {
  const client = createDocumentClient();
  return {
    telegram: createTelegramClient(botToken),
    users: createDynamoUsers({ client, tableName: config.tableName }),
    defers: createDynamoDefers({ client, tableName: config.tableName }),
    scheduler: createEventBridgeDeferScheduler(new SchedulerClient({}), config.scheduleGroup, {
      functionArn: config.l2FunctionArn,
      roleArn: config.schedulerRoleArn,
    }),
    updates: createDynamoUpdateLog({ client, tableName: config.tableName }),
    now: systemClock,
    log,
  };
}
