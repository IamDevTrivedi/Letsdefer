import { describe, expect, it } from "vitest";
import { newDeferID } from "./ids.ts";

describe("newDeferID", () => {
  it("returns a fresh lowercase UUID v4 on every call", () => {
    const first = newDeferID();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newDeferID()).not.toBe(first);
  });
});
