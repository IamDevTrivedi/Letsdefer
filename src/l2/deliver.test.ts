import { describe, expect, it } from "vitest";
import { TelegramApiError } from "../telegram/client.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { deliverDefer } from "./deliver.ts";

const SNOOZE_BUTTON = [[{ text: "Snooze 5 minutes", callbackData: "snooze|d9" }]];

describe("deliverDefer", () => {
  it("sends the task as a reminder with a Snooze button, then marks the defer sent", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9" }));
    deps.now.set(Date.parse("2026-12-25T12:30:05.000Z"));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank", keyboard: SNOOZE_BUTTON },
    ]);
    expect(await deps.defers.get("d9")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:05.000Z",
    });
  });

  it("sends the reminder as a reply to the message that set the defer", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", sourceMessageID: 4100 }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank", keyboard: SNOOZE_BUTTON, replyTo: 4100 },
    ]);
  });

  it("keeps every line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: "call the bank\nask about fees" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: call the bank\nask about fees", keyboard: SNOOZE_BUTTON },
    ]);
  });

  it("sends the whole message for a defer that has no stored task", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "d9", task: undefined, message: "anything" }));
    expect(await deliverDefer(deps, "d9")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: anything", keyboard: SNOOZE_BUTTON },
    ]);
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
