import { describe, expect, it } from "vitest";
import { snoozedText, snoozeFailedText, snoozeUnavailableText } from "../bot/messages.ts";
import { deliverDefer } from "../l2/deliver.ts";
import { createLogger } from "../shared/log.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleSnoozeCallback, SNOOZE_CALLBACK_PREFIX } from "./snooze.ts";

const privateChat = { id: 9, type: "private" };
// 6:00 PM on Friday 25 December in Kolkata: the moment the reminder for the fakes' defer arrives.
const DELIVERED_AT = Date.parse("2026-12-25T12:30:00.000Z");
const press = (deferID: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 800, chat: privateChat },
  data: `${SNOOZE_CALLBACK_PREFIX}${deferID}`,
});

// The clock is the moment the reminder for "Sleep" has just arrived.
const withSentDefer = async (overrides?: Partial<Parameters<typeof aDefer>[0]>) => {
  const deps = createTestDeps();
  await deps.defers.create(
    aDefer({ status: "SENT", task: "Sleep", sourceMessageID: 4100, ...overrides }),
  );
  deps.now.set(DELIVERED_AT);
  return deps;
};

describe("handleSnoozeCallback", () => {
  it("moves the reminder five minutes ahead and confirms with the new time", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-25T12:35:00" },
    ]);
    expect(await deps.defers.get("9-1")).toMatchObject({
      status: "PENDING",
      fireAt: Date.parse("2026-12-25T12:35:00.000Z"),
      fireAtUtc: "2026-12-25T12:35:00.000Z",
      updatedAt: "2026-12-25T12:30:00.000Z",
    });
    expect(deps.telegram.answers).toEqual([snoozedText("today at 6:05 PM")]);
    expect(deps.telegram.edits).toEqual([
      { chatID: 9, messageID: 800, text: "Reminder: Sleep", keyboard: [] },
    ]);
  });

  it("lists the defer again and delivers it again, with a button of its own", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-1"]);

    deps.now.set(Date.parse("2026-12-25T12:35:00.000Z"));
    expect(await deliverDefer(deps, "9-1")).toBe("sent");
    expect(deps.telegram.sent).toEqual([
      {
        chatID: 9,
        text: "Reminder: Sleep",
        keyboard: [[{ text: "Snooze 5 minutes", callbackData: "snooze|9-1" }]],
        replyTo: 4100,
      },
    ]);
  });

  it("answers a second press with the time that was already set", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    deps.now.set(DELIVERED_AT + 1000);
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([
      snoozedText("today at 6:05 PM"),
      snoozedText("today at 6:05 PM"),
    ]);
    expect(deps.scheduler.created).toHaveLength(1);
  });

  it("keeps the reminder when two presses overlap and the other one is the one that took", async () => {
    const deps = await withSentDefer();
    const { rescheduleIfSent } = deps.defers;
    deps.defers.rescheduleIfSent = async (...args) => {
      await rescheduleIfSent(...args);
      return false;
    };

    await handleSnoozeCallback(deps, press("9-1"), "9-1");

    expect(deps.scheduler.cancelled).toEqual([]);
    expect(deps.telegram.answers).toEqual([snoozedText("today at 6:05 PM")]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "PENDING" });
  });

  it("cancels the schedule it made when the defer was deleted while it was scheduling", async () => {
    const deps = await withSentDefer();
    deps.defers.rescheduleIfSent = async () => {
      await deps.defers.setStatusIfPending("9-1", "DELETED", "2026-12-25T12:30:01.000Z");
      return false;
    };

    await handleSnoozeCallback(deps, press("9-1"), "9-1");

    expect(deps.scheduler.cancelled).toEqual(["9-1"]);
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText]);
    expect(deps.telegram.edits).toEqual([]);
  });

  it("leaves the defer as it was and asks for another press when the scheduler refuses", async () => {
    const deps = await withSentDefer();
    deps.scheduler.createError = new Error("ThrottlingException");
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeFailedText]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "SENT", fireAt: DELIVERED_AT });
    expect(deps.telegram.edits).toEqual([]);
  });

  it("asks for another press when the new time cannot be saved", async () => {
    const deps = await withSentDefer();
    deps.defers.rescheduleIfSent = async () => {
      throw new Error("DynamoDB down");
    };
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeFailedText]);
    expect(await deps.defers.get("9-1")).toMatchObject({ status: "SENT" });
  });

  it.each([
    ["still pending and overdue", aDefer({ status: "PENDING" })],
    ["deleted", aDefer({ status: "DELETED" })],
    ["failed", aDefer({ status: "FAILED" })],
  ])("refuses a defer that is %s", async (_case, record) => {
    const deps = createTestDeps();
    await deps.defers.create(record);
    deps.now.set(DELIVERED_AT);
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText]);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("refuses a defer that does not exist, and one that belongs to someone else", async () => {
    const deps = await withSentDefer();
    await handleSnoozeCallback(deps, press("missing"), "missing");
    await handleSnoozeCallback(deps, press("9-1", 8), "9-1");
    expect(deps.telegram.answers).toEqual([snoozeUnavailableText, snoozeUnavailableText]);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("logs the snooze with the defer ID only and never the task", async () => {
    const deps = await withSentDefer();
    const lines: string[] = [];
    deps.log = createLogger("debug", (line) => lines.push(line));
    await handleSnoozeCallback(deps, press("9-1"), "9-1");
    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toEqual([
      expect.objectContaining({ level: "info", message: "defer.snoozed", deferID: "9-1" }),
    ]);
    expect(lines.join("\n")).not.toContain("Sleep");
  });
});
