import { describe, expect, it } from "vitest";
import { parseDeferMessage } from "../defer/parser.ts";
import { TEST_NOW } from "../test-support/fakes.ts";
import {
  allDefersDeletedText,
  deferScheduledText,
  EXAMPLES,
  helpText,
  inThePastText,
  listFooterText,
  snoozeButton,
  snoozedText,
  tooFarText,
  tooSoonText,
} from "./messages.ts";

describe("bot copy", () => {
  it("takes the lead time and the horizon from the settings", () => {
    expect(tooSoonText).toBe("That's too close to now. Pick a time at least 2 minutes ahead.");
    expect(tooFarText).toBe("That's too far ahead. Pick a time within 365 days.");
  });

  it("names the time that has passed", () => {
    expect(inThePastText("Mon 21 Dec 2026, 6 PM")).toBe(
      "Mon 21 Dec 2026, 6 PM has already passed.",
    );
  });

  it("acknowledges with the task, a friendly time and the defer's number", () => {
    expect(deferScheduledText("call the bank", "tomorrow at 6 PM", "#12")).toBe(
      'Got it. I\'ll remind you about "call the bank" tomorrow at 6 PM.\n\nDefer #12',
    );
  });

  it("confirms a snooze with the new time", () => {
    expect(snoozedText("today at 6:05 PM")).toBe("OK. I'll remind you again today at 6:05 PM.");
  });

  it("names the snooze length in the button and in the help", () => {
    expect(snoozeButton).toBe("Snooze 5 minutes");
    expect(helpText).toContain("Snooze button that moves it 5 minutes later");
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

  it("lists every command in the help, after examples in plain words", () => {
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
    for (const example of EXAMPLES) {
      expect(helpText).toContain(example);
    }
    expect(helpText).toContain("A day without a time means 12 PM that day.");
  });

  it("shows only examples the parser reads", () => {
    for (const example of EXAMPLES) {
      expect(parseDeferMessage(example, TEST_NOW, "Asia/Kolkata")).toMatchObject({ ok: true });
    }
  });
});
