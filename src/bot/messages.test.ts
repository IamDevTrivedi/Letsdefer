import { describe, expect, it } from "vitest";
import {
  deferScheduledText,
  helpText,
  inThePastText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";

describe("bot copy", () => {
  it("takes the lead time and the horizon from the settings", () => {
    expect(tooSoonText).toBe("That's too close to now. Pick a time at least 2 minutes ahead.");
    expect(tooFarText).toBe("That's too far ahead. Pick a time within 365 days.");
  });

  it("suggests a year only when asked", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6:00 PM", true)).toBe(
      "Mon 21 Dec 2026, 6:00 PM has already passed. If you meant next year, include the year.",
    );
    expect(inThePastText("Mon 21 Dec 2026, 6:00 PM", false)).toBe(
      "Mon 21 Dec 2026, 6:00 PM has already passed.",
    );
  });

  it("acknowledges with the local time, the zone and the Defer ID", () => {
    expect(deferScheduledText("Fri 25 Dec 2026, 6:00 PM", "Asia/Kolkata", "abc")).toBe(
      "Defer scheduled for Fri 25 Dec 2026, 6:00 PM (Asia/Kolkata)\nDefer ID: abc",
    );
    expect(helpText).toContain("25 Dec 6:00pm call the bank");
  });
});
