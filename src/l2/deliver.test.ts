import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

const ORIGINAL = "25 Dec 6:00pm call the bank";

describe("deliverDefer", () => {
  it("sends the original message verbatim, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", message: ORIGINAL }));
    deps.now.set(Date.parse("2026-12-25T12:30:05.000Z"));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: ORIGINAL }]);
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:05.000Z",
    });
  });

  it("sends nothing for an unknown defer", async () => {
    const deps = createTestDeps();
    expect(await deliverDefer(deps, "missing")).toBe("skipped");
    expect(deps.telegram.sent).toEqual([]);
  });

  it.each(["DELETED", "SENT"] as const)(
    "sends nothing for a defer that is already %s",
    async (status) => {
      const deps = createTestDeps();
      await deps.defers.create(aDefer({ deferID: "d9", status }));
      expect(await deliverDefer(deps, "d9")).toBe("skipped");
      expect(deps.telegram.sent).toEqual([]);
    },
  );

  it("gives up on a user who blocked the bot", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.telegram.sendMessageError = new TelegramApiError(
      403,
      "Forbidden: bot was blocked by the user",
    );
    expect(await deliverDefer(deps, "d9")).toBe("failed");
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "FAILED",
      failureReason: "UNDELIVERABLE",
    });
  });

  it("rethrows a rate limit so Lambda retries, leaving the defer pending", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.telegram.sendMessageError = new TelegramApiError(429, "Too Many Requests", 7);
    await expect(deliverDefer(deps, "d9")).rejects.toMatchObject({ status: 429 });
    expect(await deps.defers.get("d9")).toMatchObject({ status: "PENDING" });
  });
});
