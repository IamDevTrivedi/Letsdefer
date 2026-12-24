import { describe, expect, it } from "vitest";
import { LIST_TASK_MAX_CHARS } from "../config/settings.ts";
import { aDefer } from "../test-support/fakes.ts";
import { taskExcerpt, taskOf } from "./task.ts";

describe("taskOf", () => {
  it("gives the stored task", () => {
    expect(taskOf(aDefer({ task: "Sleep" }))).toBe("Sleep");
  });

  it("gives the whole message for a defer that has no stored task", () => {
    expect(taskOf(aDefer({ task: undefined, message: "anything" }))).toBe("anything");
  });
});

describe("taskExcerpt", () => {
  it("keeps only the first line, within the length limit", () => {
    expect(taskExcerpt("call the bank\nask about fees")).toBe("call the bank");
    expect(taskExcerpt("pay   the   rent")).toBe("pay the rent");
    expect(taskExcerpt("a".repeat(100))).toBe(`${"a".repeat(LIST_TASK_MAX_CHARS)}...`);
  });
});
