import { describe, expect, it } from "vitest";
import { createTestDeps } from "../test-support/fakes.ts";
import { handleMyTimeCommand, mytimeText } from "./mytime.ts";

describe("mytimeText", () => {
  it("shows the offset in force on that date, with its sign", () => {
    const summer = mytimeText(Date.parse("2026-07-01T10:00:00.000Z"), "Europe/London");
    expect(summer).toContain("Your time zone: Europe/London (UTC+01:00)");
    const winter = mytimeText(Date.parse("2026-12-22T10:00:00.000Z"), "Europe/London");
    expect(winter).toContain("Your time zone: Europe/London (UTC+00:00)");
    const newYork = mytimeText(Date.parse("2026-12-22T10:00:00.000Z"), "America/New_York");
    expect(newYork).toContain("Your time zone: America/New_York (UTC-05:00)");
  });

  it("writes midnight as 12 AM and 00, and keeps the local date when it is ahead of UTC's", () => {
    // Half an hour before the end of 23 December in Kolkata is the middle of that afternoon in UTC.
    const text = mytimeText(Date.parse("2026-12-23T18:30:00.000Z"), "Asia/Kolkata");
    expect(text).toContain("Thursday, 24 December 2026, 12:00:00 AM (00:00:00)");
    expect(text).toContain("Wednesday, 23 December 2026, 6:30:00 PM (18:30:00)");
  });
});

describe("handleMyTimeCommand", () => {
  it("tells the user the moment in the zone the bot has for them, and in UTC", async () => {
    const deps = createTestDeps();
    await handleMyTimeCommand(deps, 9, "Asia/Kolkata");
    expect(deps.telegram.sent).toEqual([
      {
        chatID: 9,
        text: [
          "Your time zone: Asia/Kolkata (UTC+05:30)",
          "",
          "Now, in your time zone:",
          "Tuesday, 22 December 2026, 3:30:00 PM (15:30:00)",
          "",
          "The same moment in UTC:",
          "Tuesday, 22 December 2026, 10:00:00 AM (10:00:00)",
          "",
          "Wrong time zone? Change it with /changetimezone.",
        ].join("\n"),
      },
    ]);
  });
});
