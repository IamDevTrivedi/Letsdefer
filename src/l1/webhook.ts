import type { Deps } from "../bot/deps.ts";
import { genericFailureText } from "../bot/messages.ts";
import type { BotSecrets } from "../config/secrets.ts";
import { parseUpdate, type Update } from "../telegram/types.ts";
import { isAuthorized } from "../telegram/webhook.ts";
import { routeUpdate } from "./router.ts";

export type FunctionUrlRequest = {
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
};

export type HttpResponse = {
  statusCode: number;
};

const errorFields = (error: unknown) => ({
  errorName: error instanceof Error ? error.name : "UnknownError",
  errorMessage: error instanceof Error ? error.message : String(error),
});

const privateChatId = (update: Update): number | undefined => {
  const chat = update.message?.chat ?? update.callbackQuery?.message?.chat;
  return chat?.type === "private" ? chat.id : undefined;
};

export async function handleWebhook(
  context: { secrets: BotSecrets; deps: Deps },
  event: FunctionUrlRequest,
): Promise<HttpResponse> {
  const { secrets, deps } = context;

  if (!isAuthorized(event.headers ?? {}, secrets.webhookSecret)) {
    deps.log.warn("webhook.unauthorized");
    return { statusCode: 401 };
  }

  if (!event.body) {
    return { statusCode: 200 };
  }

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { statusCode: 200 };
  }

  const update = parseUpdate(parsed);
  if (!update) {
    return { statusCode: 200 };
  }

  try {
    await routeUpdate(deps, update);
  } catch (error) {
    deps.log.error("webhook.failed", { updateId: update.updateId, ...errorFields(error) });
    const chatID = privateChatId(update);
    if (chatID !== undefined) {
      try {
        await deps.telegram.sendMessage(chatID, genericFailureText);
      } catch (sendError) {
        deps.log.error("webhook.apology_failed", {
          updateId: update.updateId,
          ...errorFields(sendError),
        });
      }
    }
  }

  return { statusCode: 200 };
}
