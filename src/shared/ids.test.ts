import { describe, expect, it } from "vitest";
import { deferIDFor, deferLabel, deferNumber } from "./ids.ts";

describe("defer ids", () => {
  it("builds an id from the owner and the number", () => {
    expect(deferIDFor(9, 12)).toBe("9-12");
  });

  it("reads the number back out", () => {
    expect(deferNumber("9-12")).toBe(12);
  });

  it("sees no number in an id of any other shape", () => {
    for (const id of ["", "12", "9-", "9-0", "9-012", "9-1-2", "9-1x", "d1"]) {
      expect(deferNumber(id)).toBeUndefined();
    }
  });

  it("labels a numbered id with its number and leaves any other id as it is", () => {
    expect(deferLabel("9-12")).toBe("#12");
    expect(deferLabel("b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad")).toBe(
      "b48ab9b0-a3f1-4f80-8334-a1d0b96dc7ad",
    );
  });
});
