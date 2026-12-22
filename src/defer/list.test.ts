import { describe, expect, it } from "vitest";
import {
  deferListItemText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS, LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand, taskExcerpt } from "./list.ts";

describe("taskExcerpt", () => {
  it("keeps only the task, on one line, within the length limit", () => {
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

  it("lists pending defers soonest first, with local time and the delete command", async () => {
    const deps = createTestDeps();
    await deps.defers.create(
      aDefer({
        deferID: "b",
        fireAt: Date.parse("2026-12-26T06:30:00.000Z"),
        message: "26 Dec 12:00pm gym",
      }),
    );
    await deps.defers.create(aDefer({ deferID: "a" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        deferListItemText("Fri 25 Dec 2026, 6:00 PM", "call the bank", "a"),
        deferListItemText("Sat 26 Dec 2026, 12:00 PM", "gym", "b"),
      ].join("\n\n"),
    );
  });

  it("shows LIST_MAX_ITEMS defers at most and counts the rest", async () => {
    const deps = createTestDeps();
    for (let index = 0; index < LIST_MAX_ITEMS + 3; index++) {
      await deps.defers.create(aDefer({ deferID: `d${index}`, fireAt: index + 1 }));
    }
    await handleListCommand(deps, 9, 9);
    const text = deps.telegram.sent[0]?.text ?? "";
    expect(text.match(/\/delete /g)).toHaveLength(LIST_MAX_ITEMS);
    expect(text.endsWith(moreDefersText(3))).toBe(true);
  });
});
