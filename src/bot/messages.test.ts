import { describe, expect, it } from "vitest";
import {
  allDefersDeletedText,
  deferScheduledText,
  helpText,
  inThePastText,
  listFooterText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";

describe("bot copy", () => {
  it("takes the lead time and the horizon from the settings", () => {
    expect(tooSoonText).toBe("That's too close to now. Pick a time at least 2 minutes ahead.");
    expect(tooFarText).toBe("That's too far ahead. Pick a time within 365 days.");
  });

  it("suggests a year only when asked", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", true)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed. If you meant next year, include the year.",
    );
    expect(inThePastText("Mon 21 Dec 2026, 6 PM", false)).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed.",
    );
  });

  it("acknowledges with the task, a friendly time and the defer's number", () => {
    expect(deferScheduledText("call the bank", "tomorrow at 6 PM", "#12")).toBe(
      'Got it. I\'ll remind you about "call the bank" tomorrow at 6 PM.\n\nDefer #12',
    );
  });

  it("shows /delete with a real number, or without one", () => {
    expect(listFooterText(12)).toBe("To remove one, send /delete and its number, like /delete 12.");
    expect(listFooterText()).toBe("To remove one, send /delete and its number.");
  });

  it("counts the defers it deleted", () => {
    expect(allDefersDeletedText(1)).toBe(
      "Done. I deleted your 1 pending defer and won't remind you about it anymore.",
    );
    expect(allDefersDeletedText(3)).toBe(
      "Done. I deleted 3 defers and won't remind you about them anymore.",
    );
  });

  it("lists every command in the help, with a second example that carries a year", () => {
    for (const command of [
      "/start",
      "/mytime",
      "/list",
      "/delete 12",
      "/delete all",
      "/changetimezone",
      "/help",
    ]) {
      expect(helpText).toContain(`${command} - `);
    }
    expect(helpText).toContain("25 Dec 2027 9:00am renew my passport");
  });
});
