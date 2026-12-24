import { describe, expect, it, vi } from "vitest";
import {
  inThePastText,
  noDateText,
  noTaskText,
  recurringText,
  scheduleFailedText,
  tooFarText,
  tooSoonText,
} from "../bot/messages.ts";
import { RETENTION_SECONDS } from "../config/settings.ts";
import { createLogger } from "../shared/log.ts";
import { createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { handleDeferMessage } from "./create.ts";

const CHAT = 9;
const user = {
  telegramID: 9,
  timezone: "Asia/Kolkata",
  createdAt: "2026-12-22T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
};
const GOOD = "25 Dec 6:00pm call the bank";
// 6 PM on Friday 25 December in Kolkata: three days after the fakes' clock starts.
const ACK = 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1';
const FIRE_AT = Date.parse("2026-12-25T12:30:00.000Z");
// Every message arrives as Telegram message 77.
const schedule = (deps: TestDeps, text: string) => handleDeferMessage(deps, user, CHAT, text, 77);

describe("handleDeferMessage", () => {
  it("saves the defer, then schedules it, then acknowledges with the task, the time and its number", async () => {
    const base = createTestDeps();
    const order: string[] = [];
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        create: async (record) => {
          order.push("save");
          await base.defers.create(record);
        },
      },
      scheduler: {
        ...base.scheduler,
        create: async (deferID, at) => {
          order.push("schedule");
          await base.scheduler.create(deferID, at);
        },
      },
    };

    await schedule(deps, GOOD);

    expect(order).toEqual(["save", "schedule"]);
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-25T12:30:00" },
    ]);
    expect(await deps.defers.get("9-1")).toEqual({
      deferID: "9-1",
      telegramID: 9,
      message: GOOD,
      task: "call the bank",
      sourceMessageID: 77,
      fireAt: FIRE_AT,
      fireAtUtc: "2026-12-25T12:30:00.000Z",
      status: "PENDING",
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
      expireAt: FIRE_AT / 1000 + RETENTION_SECONDS,
    });
    expect(deps.telegram.sent).toEqual([
      {
        chatID: CHAT,
        text: ACK,
        keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
      },
    ]);
  });

  it("reads a sentence, and stores the task it read", async () => {
    const deps = createTestDeps();
    await schedule(deps, "Remind me to Sleep at 11pm today.");
    expect(await deps.defers.get("9-1")).toMatchObject({
      message: "Remind me to Sleep at 11pm today.",
      task: "Sleep",
      fireAt: Date.parse("2026-12-22T17:30:00.000Z"),
    });
    expect(deps.telegram.sent[0]?.text).toBe(
      'Got it. I\'ll remind you about "Sleep" today at 11 PM.\n\nDefer #1',
    );
  });

  it("reads the time in the user's own time zone", async () => {
    const deps = createTestDeps();
    await handleDeferMessage(
      deps,
      { ...user, timezone: "Europe/London" },
      CHAT,
      "Remind me to sleep at 11pm tonight",
      77,
    );
    expect(deps.scheduler.created).toEqual([
      { deferID: "9-1", atExpressionTime: "2026-12-22T23:00:00" },
    ]);
  });

  it("numbers each user's defers from 1", async () => {
    const deps = createTestDeps();
    await schedule(deps, GOOD);
    await schedule(deps, "26 Dec 9:00am gym");
    expect(deps.scheduler.created.map((created) => created.deferID)).toEqual(["9-1", "9-2"]);

    const other = createTestDeps();
    await handleDeferMessage(other, { ...user, telegramID: 10 }, CHAT, GOOD, 77);
    expect(other.scheduler.created[0]?.deferID).toBe("10-1");
  });

  it("does not use up a number for a message it cannot schedule", async () => {
    const deps = createTestDeps();
    await schedule(deps, "call the bank");
    await schedule(deps, GOOD);
    expect(deps.scheduler.created[0]?.deferID).toBe("9-1");
  });

  it("never reuses the number of a defer that could not be scheduled", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await schedule(deps, GOOD);
    deps.scheduler.createError = undefined;
    await schedule(deps, GOOD);
    expect((await deps.defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["9-2"]);
  });

  it("quotes only the first line of a task that runs over several", async () => {
    const deps = createTestDeps();
    await schedule(deps, "25 Dec 6:00pm call the bank\nask about fees");
    expect(deps.telegram.sent[0]?.text).toBe(ACK);
    expect(await deps.defers.get("9-1")).toMatchObject({
      task: "call the bank\nask about fees",
    });
  });

  it("names the year only when the defer is not in this one", async () => {
    const deps = createTestDeps();
    await schedule(deps, "2 Jan 2027 9:00am renew my passport");
    expect(deps.telegram.sent[0]?.text).toBe(
      'Got it. I\'ll remind you about "renew my passport" 2 Jan 2027 at 9 AM.\n\nDefer #1',
    );
  });

  it("answers a message without a readable date with the format help", async () => {
    const deps = createTestDeps();
    await schedule(deps, "call the bank");
    expect(deps.telegram.sent[0]?.text).toBe(noDateText);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("says it cannot repeat a reminder, and schedules nothing", async () => {
    const deps = createTestDeps();
    await schedule(deps, "Take pills every day at 9am");
    expect(deps.telegram.sent[0]?.text).toBe(recurringText);
    expect(deps.scheduler.created).toEqual([]);
  });

  it("answers a message without a task", async () => {
    const deps = createTestDeps();
    await schedule(deps, "25 Dec 18:00");
    expect(deps.telegram.sent[0]?.text).toBe(noTaskText);
  });

  it.each([
    ["yesterday 6:00pm call the bank", inThePastText("Mon 21 Dec 2026, 6 PM")],
    ["22 Dec 3:31pm call the bank", tooSoonText],
    ["22 Dec 2028 6:00pm call the bank", tooFarText],
  ])("explains why %j cannot be scheduled", async (text, reply) => {
    const deps = createTestDeps();
    await schedule(deps, text);
    expect(deps.telegram.sent[0]?.text).toBe(reply);
    expect(deps.scheduler.created).toEqual([]);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("deletes the saved defer and apologises when the scheduler refuses", async () => {
    const deps = createTestDeps();
    deps.scheduler.createError = new Error("ThrottlingException");
    await schedule(deps, GOOD);
    expect(deps.telegram.sent[0]?.text).toBe(scheduleFailedText);
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("logs rollback failure without throwing and still apologises", async () => {
    const base = createTestDeps();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("debug", (line) => lines.push(line)),
      defers: {
        ...base.defers,
        remove: vi.fn().mockRejectedValue(new Error("remove failed")),
      },
    };
    deps.scheduler.createError = Object.assign(new Error("call the bank"), {
      name: "ThrottlingException",
    });

    await schedule(deps, GOOD);

    expect(deps.telegram.sent[0]?.text).toBe(scheduleFailedText);
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(parsed).toEqual([
      expect.objectContaining({
        level: "warn",
        message: "defer.schedule_failed",
        deferID: "9-1",
        error: "ThrottlingException",
      }),
      expect.objectContaining({
        level: "error",
        message: "defer.rollback_failed",
        deferID: "9-1",
        error: "Error",
      }),
    ]);
    expect(lines.join("\n")).not.toContain("call the bank");
  });

  it("logs defer.created with the defer ID only and never the message text", async () => {
    const base = createTestDeps();
    const lines: string[] = [];
    const deps: TestDeps = {
      ...base,
      log: createLogger("debug", (line) => lines.push(line)),
    };

    await schedule(deps, GOOD);

    expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>)).toEqual([
      expect.objectContaining({ level: "info", message: "defer.created", deferID: "9-1" }),
    ]);
    expect(lines.join("\n")).not.toContain("call the bank");
  });

  it("lets a failed save propagate without touching the scheduler", async () => {
    const base = createTestDeps();
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        create: vi.fn().mockRejectedValue(new Error("DynamoDB down")),
      },
    };
    await expect(schedule(deps, GOOD)).rejects.toThrow("DynamoDB down");
    expect(base.scheduler.created).toEqual([]);
    expect(base.telegram.sent).toEqual([]);
  });
});
