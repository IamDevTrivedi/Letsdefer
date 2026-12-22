import { describe, expect, it } from "vitest";
import { ConfigError } from "../shared/errors.ts";
import { loadConfig } from "./env.ts";

const valid = {
  TABLE_NAME: "letsdefer",
  SCHEDULE_GROUP: "letsdefer",
  BOT_TOKEN_PARAMETER_NAME: "/letsdefer/bot-token",
  WEBHOOK_SECRET_PARAMETER_NAME: "/letsdefer/webhook-secret",
  L2_FUNCTION_ARN: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
  SCHEDULER_ROLE_ARN: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
};

describe("loadConfig", () => {
  it("reads every required variable and defaults the log level to info", () => {
    expect(loadConfig(valid)).toEqual({
      tableName: "letsdefer",
      scheduleGroup: "letsdefer",
      botTokenParameterName: "/letsdefer/bot-token",
      webhookSecretParameterName: "/letsdefer/webhook-secret",
      l2FunctionArn: "arn:aws:lambda:ap-south-1:123456789012:function:letsdefer-l2",
      schedulerRoleArn: "arn:aws:iam::123456789012:role/letsdefer-scheduler",
      logLevel: "info",
    });
  });

  it("names every missing variable in one error", () => {
    expect(() => loadConfig({ TABLE_NAME: "letsdefer" })).toThrow(ConfigError);
    expect(() => loadConfig({ TABLE_NAME: "letsdefer" })).toThrow(
      /SCHEDULE_GROUP, BOT_TOKEN_PARAMETER_NAME, WEBHOOK_SECRET_PARAMETER_NAME, L2_FUNCTION_ARN, SCHEDULER_ROLE_ARN/,
    );
  });

  it("accepts a log level in any case and rejects an unknown one", () => {
    expect(loadConfig({ ...valid, LOG_LEVEL: "WARN" }).logLevel).toBe("warn");
    expect(() => loadConfig({ ...valid, LOG_LEVEL: "loud" })).toThrow(ConfigError);
  });
});
