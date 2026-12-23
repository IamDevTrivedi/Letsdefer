import { describe, expect, it } from "vitest";
import {
  allDefersDeletedText,
  deferDeletedText,
  deferNotFoundText,
  deleteUsageText,
  noDefersToDeleteText,
} from "../bot/messages.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import {
  deleteAllDefers,
  deleteDefer,
  handleDeleteCallback,
  handleDeleteCommand,
  parseDeleteTarget,
} from "./delete.ts";

const press = (data: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});
const seeded = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.defers.create(aDefer({ deferID: "9-7" }));
  return deps;
};

describe("parseDeleteTarget", () => {
  it.each([
    ["all", { kind: "all" }],
    [" ALL ", { kind: "all" }],
    ["12", { kind: "one", number: 12 }],
    [" #12 ", { kind: "one", number: 12 }],
  ])("reads %j", (argument, target) => {
    expect(parseDeleteTarget(argument)).toEqual(target);
  });

  it.each(["", "0", "-3", "1.5", "7 8", "abc", "9-7", undefined])(
    "reads nothing in %j",
    (argument) => {
      expect(parseDeleteTarget(argument)).toBeUndefined();
    },
  );
});

describe("deleteDefer", () => {
  it("marks the defer deleted before cancelling its schedule, then returns it", async () => {
    const base = await seeded();
    const order: string[] = [];
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        setStatusIfPending: async (deferID, status, nowIso, failureReason) => {
          order.push("mark");
          return base.defers.setStatusIfPending(deferID, status, nowIso, failureReason);
        },
      },
      scheduler: {
        ...base.scheduler,
        cancel: async (deferID) => {
          order.push("cancel");
          await base.scheduler.cancel(deferID);
        },
      },
    };
    expect(await deleteDefer(deps, 9, "9-7")).toMatchObject({
      deferID: "9-7",
      message: "25 Dec 6:00pm call the bank",
    });
    expect(order).toEqual(["mark", "cancel"]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "DELETED" });
  });

  it("answers undefined for an unknown number, someone else's defer, or one no longer pending", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "8-7", telegramID: 8 }));
    await deps.defers.create(aDefer({ deferID: "9-8", status: "SENT" }));
    expect(await deleteDefer(deps, 9, "9-99")).toBeUndefined();
    expect(await deleteDefer(deps, 9, "8-7")).toBeUndefined();
    expect(await deleteDefer(deps, 9, "9-8")).toBeUndefined();
    expect(deps.scheduler.cancelled).toEqual([]);
    expect(await deps.defers.get("8-7")).toMatchObject({ status: "PENDING" });
  });

  it("still returns the defer when its schedule cannot be cancelled", async () => {
    const deps = await seeded();
    deps.scheduler.cancelError = new Error("ThrottlingException");
    expect(await deleteDefer(deps, 9, "9-7")).toMatchObject({ deferID: "9-7" });
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "DELETED" });
  });
});

describe("deleteAllDefers", () => {
  it("deletes only the caller's pending defers and cancels each schedule", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: 1000 }));
    await deps.defers.create(aDefer({ deferID: "9-3", status: "SENT" }));
    await deps.defers.create(aDefer({ deferID: "8-1", telegramID: 8, fireAt: 500 }));

    const deleted = await deleteAllDefers(deps, 9);

    expect(deleted.map((defer) => defer.deferID).sort()).toEqual(["9-2", "9-7"]);
    expect([...deps.scheduler.cancelled].sort()).toEqual(["9-2", "9-7"]);
    expect(await deps.defers.listPending(9)).toEqual([]);
    expect(await deps.defers.get("8-1")).toMatchObject({ status: "PENDING" });
    expect(await deps.defers.get("9-3")).toMatchObject({ status: "SENT" });
  });

  it("deletes side by side rather than one after another", async () => {
    const base = await seeded();
    await base.defers.create(aDefer({ deferID: "9-8", fireAt: 2000 }));
    const started: string[] = [];
    let release = (): void => {};
    const bothStarted = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deps: TestDeps = {
      ...base,
      defers: {
        ...base.defers,
        setStatusIfPending: async (deferID, status, nowIso, failureReason) => {
          started.push(deferID);
          if (started.length === 2) {
            release();
          }
          // One after another, the first defer would wait forever for the second.
          await bothStarted;
          return base.defers.setStatusIfPending(deferID, status, nowIso, failureReason);
        },
      },
    };

    const deleted = await deleteAllDefers(deps, 9);

    expect(deleted).toHaveLength(2);
  });

  it("returns nothing when there is nothing to delete", async () => {
    const deps = createTestDeps();
    expect(await deleteAllDefers(deps, 9)).toEqual([]);
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});

describe("handleDeleteCommand", () => {
  it("explains the command when the argument is missing, or is neither a number nor all", async () => {
    const deps = await seeded();
    for (const argument of [undefined, "", "abc"]) {
      await handleDeleteCommand(deps, 9, 9, argument);
    }
    expect(deps.telegram.sent).toEqual([
      { chatID: 9, text: deleteUsageText },
      { chatID: 9, text: deleteUsageText },
      { chatID: 9, text: deleteUsageText },
    ]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
  });

  it("confirms a deleted defer", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "7");
    expect(deps.telegram.sent[0]?.text).toBe(deferDeletedText("call the bank"));
  });

  it("reads the number as the sender's own", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 8, "7");
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });

  it("answers not found for a number the sender has no defer under", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "#99");
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
  });

  it("deletes every pending defer on all, in any letter case", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: 1000 }));
    await handleDeleteCommand(deps, 9, 9, "ALL");
    expect(deps.telegram.sent[0]?.text).toBe(allDefersDeletedText(2));
    expect(await deps.defers.listPending(9)).toEqual([]);
  });

  it("says so when all finds nothing to delete", async () => {
    const deps = createTestDeps();
    await handleDeleteCommand(deps, 9, 9, "all");
    expect(deps.telegram.sent[0]?.text).toBe(noDefersToDeleteText);
  });
});

describe("handleDeleteCallback", () => {
  it("rewrites the acknowledgement without its button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|9-7"), "9-7");
    expect(deps.telegram.answers).toEqual([deferDeletedText("call the bank")]);
    expect(deps.telegram.edits).toEqual([
      { chatID: 9, messageID: 5, text: deferDeletedText("call the bank") },
    ]);
  });

  it("keeps the button's answer within Telegram's 200 characters", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({ deferID: "9-7", message: `25 Dec 6:00pm ${"a".repeat(300)}` }),
    );
    await handleDeleteCallback(deps, press("del|9-7"), "9-7");
    expect(deps.telegram.answers[0]?.length ?? 0).toBeLessThanOrEqual(200);
  });

  it("leaves the defer alone when someone else presses the button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|9-7", 8), "9-7");
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    expect(await deps.defers.get("9-7")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});
