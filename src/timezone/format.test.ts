import { describe, expect, it } from "vitest";
import { formatLocal } from "./format.ts";

describe("formatLocal", () => {
  it("formats weekday, day, month, year and a 12-hour time in the given zone", () => {
    expect(formatLocal(Date.parse("2026-12-25T12:30:00.000Z"), "Asia/Kolkata")).toBe(
      "Fri 25 Dec 2026, 6:00 PM",
    );
    expect(formatLocal(Date.parse("2026-12-25T18:30:00.000Z"), "Asia/Kolkata")).toBe(
      "Sat 26 Dec 2026, 12:00 AM",
    );
  });
});
