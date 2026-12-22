import { SSMClient } from "@aws-sdk/client-ssm";
import { loadConfig } from "../config/env.ts";
import { createSecretProvider, loadSecrets } from "../config/secrets.ts";
import { createLogger } from "../shared/log.ts";
import { buildL1Deps } from "./deps.ts";
import { type FunctionUrlRequest, type HttpResponse, handleWebhook } from "./webhook.ts";

const config = loadConfig();
const log = createLogger(config.logLevel);
const ssm = new SSMClient({});
const getSecrets = createSecretProvider(() => loadSecrets(config, ssm));

export async function handler(event: FunctionUrlRequest): Promise<HttpResponse> {
  const secrets = await getSecrets();
  const deps = buildL1Deps(config, secrets.botToken, log);
  return handleWebhook({ secrets, deps }, event);
}
