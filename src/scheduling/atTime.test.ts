import { describe, expect, it } from "vitest";
import { atExpressionTime } from "./atTime.ts";

describe("atExpressionTime", () => {
  it("writes an instant the way EventBridge's at() reads it: UTC, to the second", () => {
    expect(atExpressionTime(Date.parse("2026-12-25T12:30:45.987Z"))).toBe("2026-12-25T12:30:45");
  });
});
