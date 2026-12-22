import { describe, expect, it, vi } from "vitest";
import { genericFailureText } from "../bot/messages.ts";
import { createLogger } from "../shared/log.ts";
import { createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { handleWebhook } from "./webhook.ts";

const secrets = { botToken: "token", webhookSecret: "s3cret" };
const headers = { "x-telegram-bot-api-secret-token": "s3cret" };
const GOOD = "25 Dec 6:00pm call the bank";
// Every body gets its own update id: routeUpdate ignores an id it has seen.
let nextUpdateID = 1;
const message = (text: string) =>
  JSON.stringify({
    update_id: nextUpdateID++,
    message: { message_id: 5, chat: { id: 9, type: "private" }, from: { id: 9 }, text },
  });
const knownUser = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.users.upsertTimezone(9, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
  return deps;
};
const call = (deps: TestDeps, event: object) => handleWebhook({ secrets, deps }, event);

describe("handleWebhook", () => {
  it("answers 401 and does nothing when the secret header is wrong or missing", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers: {}, body: message(GOOD) })).toEqual({ statusCode: 401 });
    expect(
      await call(deps, {
        headers: { "x-telegram-bot-api-secret-token": "guess" },
        body: message(GOOD),
      }),
    ).toEqual({ statusCode: 401 });
    expect(deps.scheduler.created).toEqual([]);
    expect(deps.telegram.sent).toEqual([]);
  });

  it("returns 200 and schedules a signed update", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers, body: message(GOOD) })).toEqual({ statusCode: 200 });
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("decodes a base64 body", async () => {
    const deps = await knownUser();
    const body = Buffer.from(message(GOOD)).toString("base64");
    expect(await call(deps, { headers, body, isBase64Encoded: true })).toEqual({ statusCode: 200 });
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("returns 200 for a body that is not an update", async () => {
    const deps = await knownUser();
    expect(await call(deps, { headers, body: "not json" })).toEqual({ statusCode: 200 });
    expect(await call(deps, { headers, body: JSON.stringify({ update_id: 3 }) })).toEqual({
      statusCode: 200,
    });
    expect(deps.telegram.sent).toEqual([]);
  });

  it("answers 200, apologises once and logs the error when a flow throws", async () => {
    const base = await knownUser();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("error", (line) => lines.push(line)),
      defers: { ...base.defers, create: vi.fn().mockRejectedValue(new Error("DynamoDB down")) },
    };
    const body = message(GOOD);
    expect(await call(deps, { headers, body })).toEqual({ statusCode: 200 });
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: genericFailureText }]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("DynamoDB down");
    expect(lines[0]).not.toContain("call the bank");
    expect(JSON.parse(lines[0])).toMatchObject({
      level: "error",
      updateId: JSON.parse(body).update_id,
      errorName: "Error",
    });
  });

  it("answers 200 and sends nothing when the failing update has no chat", async () => {
    const deps = createTestDeps();
    deps.updates = {
      ...deps.updates,
      claim: vi.fn().mockRejectedValue(new Error("DynamoDB down")),
    };
    const response = await call(deps, {
      headers,
      body: JSON.stringify({
        update_id: 1000,
        callback_query: { id: "q1", from: { id: 9 }, data: "tz|Asia/Kolkata" },
      }),
    });
    expect(response).toEqual({ statusCode: 200 });
    expect(deps.telegram.sent).toEqual([]);
    expect(deps.telegram.answers).toEqual([]);
  });
});
