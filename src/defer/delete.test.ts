import { describe, expect, it } from "vitest";
import { deferDeletedText, deferNotFoundText, deleteUsageText } from "../bot/messages.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { deleteDefer, handleDeleteCallback, handleDeleteCommand } from "./delete.ts";

const press = (data: string, from = 9): CallbackQuery => ({
  id: "q1",
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});
const seeded = async () => {
  const base = createTestDeps();
  await base.defers.create(aDefer({ deferID: "d9" }));
  return base;
};

describe("deleteDefer", () => {
  it("marks the defer deleted before cancelling its schedule", async () => {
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
    expect(await deleteDefer(deps, 9, "d9")).toBe("deleted");
    expect(order).toEqual(["mark", "cancel"]);
    expect(await deps.defers.get("d9")).toMatchObject({ status: "DELETED" });
  });

  it("answers notFound for an unknown ID, a foreign ID, or one that is no longer pending", async () => {
    const deps = await seeded();
    await deps.defers.create(aDefer({ deferID: "theirs", telegramID: 8 }));
    await deps.defers.create(aDefer({ deferID: "sent", status: "SENT" }));
    expect(await deleteDefer(deps, 9, "missing")).toBe("notFound");
    expect(await deleteDefer(deps, 9, "theirs")).toBe("notFound");
    expect(await deleteDefer(deps, 9, "sent")).toBe("notFound");
    expect(deps.scheduler.cancelled).toEqual([]);
    expect(await deps.defers.get("theirs")).toMatchObject({ status: "PENDING" });
  });

  it("still reports deleted when the schedule cannot be cancelled", async () => {
    const deps = await seeded();
    deps.scheduler.cancelError = new Error("ThrottlingException");
    expect(await deleteDefer(deps, 9, "d9")).toBe("deleted");
    expect(await deps.defers.get("d9")).toMatchObject({ status: "DELETED" });
  });
});

describe("handleDeleteCommand", () => {
  it("explains the command when no ID is given", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, undefined);
    expect(deps.telegram.sent[0]?.text).toBe(deleteUsageText);
  });

  it("confirms a deleted defer", async () => {
    const deps = await seeded();
    await handleDeleteCommand(deps, 9, 9, "d9");
    expect(deps.telegram.sent[0]?.text).toBe(deferDeletedText("d9"));
  });
});

describe("handleDeleteCallback", () => {
  it("rewrites the acknowledgement without its button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|d9"), "d9");
    expect(deps.telegram.answers).toEqual([deferDeletedText("d9")]);
    expect(deps.telegram.edits).toEqual([
      { chatID: 9, messageID: 5, text: deferDeletedText("d9") },
    ]);
  });

  it("leaves the defer alone when someone else presses the button", async () => {
    const deps = await seeded();
    await handleDeleteCallback(deps, press("del|d9", 8), "d9");
    expect(deps.telegram.answers).toEqual([deferNotFoundText]);
    expect(await deps.defers.get("d9")).toMatchObject({ status: "PENDING" });
    expect(deps.scheduler.cancelled).toEqual([]);
  });
});
