import { describe, expect, it } from "vitest";
import { aDefer, createTestDeps, TEST_NOW } from "./fakes.ts";

describe("test fakes", () => {
  it("settles a PENDING defer once, then reports false", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer());
    expect(await defers.setStatusIfPending("9-1", "SENT", "2026-12-25T12:30:01.000Z")).toBe(true);
    expect(await defers.setStatusIfPending("9-1", "DELETED", "2026-12-25T12:30:02.000Z")).toBe(
      false,
    );
    expect(await defers.get("9-1")).toMatchObject({
      status: "SENT",
      updatedAt: "2026-12-25T12:30:01.000Z",
    });
  });

  it("refuses to create the same defer twice", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer());
    await expect(defers.create(aDefer())).rejects.toThrow();
  });

  it("lists only PENDING defers of one owner, soonest first", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer({ deferID: "late", fireAt: 3000 }));
    await defers.create(aDefer({ deferID: "soon", fireAt: 1000 }));
    await defers.create(aDefer({ deferID: "sent", fireAt: 2000, status: "SENT" }));
    await defers.create(aDefer({ deferID: "other", fireAt: 500, telegramID: 8 }));
    expect((await defers.listPending(9)).map((defer) => defer.deferID)).toEqual(["soon", "late"]);
  });

  it("moves a SENT defer back to PENDING with a new time, once", async () => {
    const { defers } = createTestDeps();
    await defers.create(aDefer({ status: "SENT" }));
    expect(
      await defers.rescheduleIfSent("9-1", 1_800_000_000_000, "2027-01-15T08:00:00.000Z", "now"),
    ).toBe(true);
    expect(await defers.get("9-1")).toMatchObject({
      status: "PENDING",
      fireAt: 1_800_000_000_000,
      fireAtUtc: "2027-01-15T08:00:00.000Z",
      updatedAt: "now",
    });
    expect(await defers.rescheduleIfSent("9-1", 1, "x", "now")).toBe(false);
  });

  it("claims an update id once", async () => {
    const { updates } = createTestDeps();
    expect(await updates.claim(841234567, TEST_NOW)).toBe(true);
    expect(await updates.claim(841234567, TEST_NOW + 1000)).toBe(false);
    expect(await updates.claim(841234568, TEST_NOW + 1000)).toBe(true);
  });

  it("numbers each user's defers from 1", async () => {
    const { users } = createTestDeps();
    expect(await users.nextDeferNumber(9)).toBe(1);
    expect(await users.nextDeferNumber(9)).toBe(2);
    expect(await users.nextDeferNumber(10)).toBe(1);
  });

  it("records the message a reply points at", async () => {
    const { telegram } = createTestDeps();
    await telegram.sendMessage(9, "Reminder: sleep", undefined, 4100);
    await telegram.sendMessage(9, "hello");
    expect(telegram.sent).toEqual([
      { chatID: 9, text: "Reminder: sleep", replyTo: 4100 },
      { chatID: 9, text: "hello" },
    ]);
  });

  it("records callback answer text", async () => {
    const { telegram } = createTestDeps();
    await telegram.answerCallbackQuery("cb-1", "Done");
    await telegram.answerCallbackQuery("cb-2");
    expect(telegram.answers).toEqual(["Done"]);
  });
});
