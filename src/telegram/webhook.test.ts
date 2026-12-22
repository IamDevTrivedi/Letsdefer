import { describe, expect, it } from "vitest";
import { isAuthorized } from "./webhook.ts";

describe("isAuthorized", () => {
  const secret = "s3cret";

  it("accepts the matching secret header whatever the header's case", () => {
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": secret }, secret)).toBe(true);
    expect(isAuthorized({ "X-Telegram-Bot-Api-Secret-Token": secret }, secret)).toBe(true);
  });

  it("rejects a missing header and a wrong secret", () => {
    expect(isAuthorized({}, secret)).toBe(false);
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": "nope" }, secret)).toBe(false);
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": `${secret}x` }, secret)).toBe(false);
  });

  it("rejects empty secret and empty header", () => {
    expect(isAuthorized({ "x-telegram-bot-api-secret-token": "" }, "")).toBe(false);
  });
});
