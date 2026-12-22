import { ConfigError } from "../shared/errors.ts";
import type { LogLevel } from "../shared/log.ts";

export type Config = {
  tableName: string;
  scheduleGroup: string;
  botTokenParameterName: string;
  webhookSecretParameterName: string;
  l2FunctionArn: string;
  schedulerRoleArn: string;
  logLevel: LogLevel;
};

const REQUIRED = [
  "TABLE_NAME",
  "SCHEDULE_GROUP",
  "BOT_TOKEN_PARAMETER_NAME",
  "WEBHOOK_SECRET_PARAMETER_NAME",
  "L2_FUNCTION_ARN",
  "SCHEDULER_ROLE_ARN",
] as const;

function parseLogLevel(raw: string | undefined): LogLevel {
  if (!raw) {
    return "info";
  }
  switch (raw.toLowerCase()) {
    case "debug":
      return "debug";
    case "info":
      return "info";
    case "warn":
      return "warn";
    case "error":
      return "error";
    default:
      throw new ConfigError(
        `Invalid LOG_LEVEL "${raw}". Expected one of: debug, info, warn, error.`,
      );
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variables: ${missing.join(", ")}`);
  }
  return {
    tableName: env.TABLE_NAME ?? "",
    scheduleGroup: env.SCHEDULE_GROUP ?? "",
    botTokenParameterName: env.BOT_TOKEN_PARAMETER_NAME ?? "",
    webhookSecretParameterName: env.WEBHOOK_SECRET_PARAMETER_NAME ?? "",
    l2FunctionArn: env.L2_FUNCTION_ARN ?? "",
    schedulerRoleArn: env.SCHEDULER_ROLE_ARN ?? "",
    logLevel: parseLogLevel(env.LOG_LEVEL),
  };
}
