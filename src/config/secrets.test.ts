import type { GetParameterCommand } from "@aws-sdk/client-ssm";
import { describe, expect, it, vi } from "vitest";
import { ConfigError } from "../shared/errors.ts";
import { aConfig } from "../test-support/fakes.ts";
import { createSecretProvider, loadBotToken, loadSecrets, type SsmReader } from "./secrets.ts";

const stubSsm = (values: Record<string, string | undefined>): SsmReader => ({
  send: vi.fn(async (command: GetParameterCommand) => ({
    Parameter: { Value: values[command.input.Name ?? ""] },
  })),
});

describe("loadBotToken", () => {
  it("reads only the bot token parameter decrypted", async () => {
    const ssm = stubSsm({ "/letsdefer/bot-token": "token", "/letsdefer/webhook-secret": "secret" });
    expect(await loadBotToken("/letsdefer/bot-token", ssm)).toBe("token");
    const names = vi.mocked(ssm.send).mock.calls.map((call) => call[0].input);
    expect(names).toEqual([{ Name: "/letsdefer/bot-token", WithDecryption: true }]);
  });

  it("throws ConfigError when the bot token parameter is missing or empty", async () => {
    const empty = stubSsm({ "/letsdefer/bot-token": "" });
    await expect(loadBotToken("/letsdefer/bot-token", empty)).rejects.toThrow(
      /\/letsdefer\/bot-token/,
    );
    await expect(loadBotToken("/letsdefer/bot-token", empty)).rejects.toThrow(ConfigError);

    const missing = stubSsm({});
    await expect(loadBotToken("/letsdefer/bot-token", missing)).rejects.toThrow(ConfigError);
  });
});

describe("loadSecrets", () => {
  it("reads both parameters decrypted, bot token first", async () => {
    const ssm = stubSsm({ "/letsdefer/bot-token": "token", "/letsdefer/webhook-secret": "secret" });
    expect(await loadSecrets(aConfig(), ssm)).toEqual({
      botToken: "token",
      webhookSecret: "secret",
    });
    const names = vi.mocked(ssm.send).mock.calls.map((call) => call[0].input);
    expect(names).toEqual([
      { Name: "/letsdefer/bot-token", WithDecryption: true },
      { Name: "/letsdefer/webhook-secret", WithDecryption: true },
    ]);
  });

  it("names a parameter that is missing or empty", async () => {
    const ssm = stubSsm({ "/letsdefer/bot-token": "", "/letsdefer/webhook-secret": "secret" });
    await expect(loadSecrets(aConfig(), ssm)).rejects.toThrow(/\/letsdefer\/bot-token/);
    await expect(loadSecrets(aConfig(), ssm)).rejects.toThrow(ConfigError);
  });
});

describe("createSecretProvider", () => {
  it("loads once per container and tries again after a failure", async () => {
    const secrets = { botToken: "token", webhookSecret: "secret" };
    const load = vi.fn().mockRejectedValueOnce(new Error("ssm down")).mockResolvedValue(secrets);
    const provide = createSecretProvider(load);
    await expect(provide()).rejects.toThrow("ssm down");
    expect(await provide()).toEqual(secrets);
    expect(await provide()).toEqual(secrets);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
