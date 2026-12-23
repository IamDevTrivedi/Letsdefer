import { describe, expect, it } from "vitest";
import {
  deferListItemText,
  listFooterText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
  reminderText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS, LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand } from "./list.ts";
import { taskExcerpt, taskText } from "./task.ts";

const GYM_TIME = Date.parse("2026-12-26T06:30:00.000Z"); // Saturday 26 December, 12 PM in Kolkata

describe("taskText", () => {
  it("keeps the task and drops the date and time, on every line", () => {
    expect(taskText("25 Dec 6:00pm call the bank\nask about fees")).toBe(
      "call the bank\nask about fees",
    );
  });

  it("answers the whole message when it does not start with a date", () => {
    expect(taskText("anything")).toBe("anything");
    expect(reminderText(taskText("anything"))).toBe("Reminder: anything");
  });
});

describe("taskExcerpt", () => {
  it("keeps only the first line of the task, within the length limit", () => {
    expect(taskExcerpt("25 Dec 6:00pm call the bank\nask about fees")).toBe("call the bank");
    expect(taskExcerpt("25 Dec 6:00pm pay   the   rent")).toBe("pay the rent");
    expect(taskExcerpt(`25 Dec 6:00pm ${"a".repeat(100)}`)).toBe(
      `${"a".repeat(LIST_TASK_MAX_CHARS)}...`,
    );
  });

  it("falls back to the whole message when it does not parse", () => {
    expect(taskExcerpt("anything")).toBe("anything");
  });
});

describe("handleListCommand", () => {
  it("says so when nothing is pending", async () => {
    const deps = createTestDeps();
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: noPendingDefersText }]);
  });

  it("lists pending defers soonest first, by number, with the task and a friendly time", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({ deferID: "9-2", fireAt: GYM_TIME, message: "26 Dec 12:00pm gym" }),
    );
    await deps.defers.create(aDefer({ deferID: "9-1" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        [
          deferListItemText("#1", "call the bank", "Friday at 6 PM"),
          deferListItemText("#2", "gym", "Saturday at 12 PM"),
        ].join("\n"),
        listFooterText(1),
      ].join("\n\n"),
    );
  });

  it("shows LIST_MAX_ITEMS defers at most and counts the rest", async () => {
    const deps = createTestDeps();
    for (let index = 0; index < LIST_MAX_ITEMS + 3; index++) {
      await deps.defers.create(aDefer({ deferID: `9-${index + 1}`, fireAt: index + 1 }));
    }
    await handleListCommand(deps, 9, 9);
    const text = deps.telegram.sent[0]?.text ?? "";
    expect(text.match(/^#\d+ /gm)).toHaveLength(LIST_MAX_ITEMS);
    expect(text).toContain(moreDefersText(3));
    expect(text.endsWith(listFooterText(1))).toBe(true);
  });

  it("still lists a defer whose id has no number, and leaves the example out", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        deferListItemText(
          "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad",
          "call the bank",
          "Friday at 6 PM",
        ),
        listFooterText(),
      ].join("\n\n"),
    );
  });
});
