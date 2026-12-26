import { describe, expect, it } from "vitest";
import {
  deferListItemText,
  listFooterText,
  listHeaderText,
  moreDefersText,
  noPendingDefersText,
} from "../bot/messages.ts";
import { LIST_MAX_ITEMS } from "../config/settings.ts";
import { aDefer, createTestDeps } from "../test-support/fakes.ts";
import { handleListCommand } from "./list.ts";

const GYM_TIME = Date.parse("2026-12-26T06:30:00.000Z"); // Saturday 26 December, 12 PM in Kolkata

describe("handleListCommand", () => {
  it("says so when nothing is pending", async () => {
    const deps = createTestDeps();
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent).toEqual([{ chatID: 9, text: noPendingDefersText }]);
  });

  it("lists pending defers soonest first, by number, with the task and full timestamp", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ deferID: "9-2", fireAt: GYM_TIME, task: "gym" }));
    await deps.defers.create(aDefer({ deferID: "9-1" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        [
          deferListItemText(
            "#1",
            "call the bank",
            "Friday, 25 December 2026, 6:00:00 PM (18:00:00)",
          ),
          deferListItemText("#2", "gym", "Saturday, 26 December 2026, 12:00:00 PM (12:00:00)"),
        ].join("\n"),
        listFooterText(1),
      ].join("\n\n"),
    );
  });

  it("shows the whole message of a defer that has no stored task", async () => {
    const deps = createTestDeps();
    await deps.defers.create(aDefer({ task: undefined, message: "25 Dec 6:00pm call the bank" }));
    await handleListCommand(deps, 9, 9);
    expect(deps.telegram.sent[0]?.text).toContain(
      "#1  25 Dec 6:00pm call the bank - Friday, 25 December 2026, 6:00:00 PM (18:00:00)",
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
          "Friday, 25 December 2026, 6:00:00 PM (18:00:00)",
        ),
        listFooterText(),
      ].join("\n\n"),
    );
  });
});
