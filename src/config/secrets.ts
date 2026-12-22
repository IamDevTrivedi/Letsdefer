import { GetParameterCommand } from "@aws-sdk/client-ssm";
import { ConfigError } from "../shared/errors.ts";
import type { Config } from "./env.ts";

export type BotSecrets = {
  botToken: string;
  webhookSecret: string;
};

export type SsmReader = {
  send(command: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }>;
};

async function readParameter(name: string, ssm: SsmReader): Promise<string> {
  const result = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = result.Parameter?.Value;
  if (!value) {
    throw new ConfigError(`Missing or empty SSM parameter: ${name}`);
  }
  return value;
}

export function loadBotToken(parameterName: string, ssm: SsmReader): Promise<string> {
  return readParameter(parameterName, ssm);
}

export async function loadSecrets(
  config: Pick<Config, "botTokenParameterName" | "webhookSecretParameterName">,
  ssm: SsmReader,
): Promise<BotSecrets> {
  const botToken = await readParameter(config.botTokenParameterName, ssm);
  const webhookSecret = await readParameter(config.webhookSecretParameterName, ssm);
  return { botToken, webhookSecret };
}

export function createSecretProvider<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => {
    if (!cached) {
      const pending = load().catch((error: unknown) => {
        if (cached === pending) {
          cached = undefined;
        }
        throw error;
      });
      cached = pending;
    }
    return cached;
  };
}
