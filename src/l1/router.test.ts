import { describe, expect, it } from "vitest";
import {
  changeTimezoneIntro,
  deferNotFoundText,
  helpText,
  listFooterText,
  listHeaderText,
  needsTimezoneIntro,
  noDefersToDeleteText,
  snoozeUnavailableText,
  startTextNewUser,
  startTextReturningUser,
} from "../bot/messages.ts";
import type { Update } from "../telegram/types.ts";
import { aDefer, createTestDeps, type TestDeps } from "../test-support/fakes.ts";
import { routeUpdate, splitCommand } from "./router.ts";

// Every update gets its own id: routeUpdate ignores an id it has seen.
let nextUpdateID = 1;
const privateChat = { id: 9, type: "private" };
const say = (text: string, chat = privateChat): Update => ({
  updateId: nextUpdateID++,
  message: { messageId: 5, chat, from: { id: 9 }, text },
});
const press = (data: string, chat = privateChat): Update => ({
  updateId: nextUpdateID++,
  callbackQuery: { id: "q1", from: { id: 9 }, message: { messageId: 5, chat }, data },
});
const knownUser = async (): Promise<TestDeps> => {
  const deps = createTestDeps();
  await deps.users.upsertTimezone(9, "Asia/Kolkata", "2026-12-22T10:00:00.000Z");
  return deps;
};

describe("splitCommand", () => {
  it.each([
    ["/list", "/list", undefined],
    ["/LIST@LetsDeferBot", "/list", undefined],
    ["/delete   12", "/delete", "12"],
    ["/delete", "/delete", undefined],
    ["  /help ", "/help", undefined],
  ])("splits %j", (text, command, argument) => {
    expect(splitCommand(text)).toEqual({ command, argument });
  });
});

describe("routeUpdate", () => {
  it("ignores group chats and messages without text", async () => {
    const deps = createTestDeps();
    const group = { id: -100, type: "supergroup" };
    await routeUpdate(deps, say("/list", group));
    await routeUpdate(deps, press("del|9-1", group));
    await routeUpdate(deps, {
      updateId: nextUpdateID++,
      message: { messageId: 5, chat: privateChat, from: { id: 9 } },
    });
    expect(deps.telegram.sent).toEqual([]);
    expect(deps.telegram.answers).toEqual([]);
  });

  it("does nothing when Telegram resends an update", async () => {
    const deps = await knownUser();
    const resent = say("25 Dec 6:00pm call the bank");
    await routeUpdate(deps, resent);
    await routeUpdate(deps, resent);
    expect(deps.scheduler.created).toHaveLength(1);
    expect(deps.telegram.sent).toHaveLength(1);
  });

  it("shows a new user the picker and does not schedule the first message", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
    expect(deps.scheduler.created).toEqual([]);
  });

  it("schedules a message for a known user, answers with the task, the time and the number, and keeps the message id", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("25 Dec 6:00pm call the bank"));
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: 'Got it. I\'ll remind you about "call the bank" Friday at 6 PM.\n\nDefer #1',
      keyboard: [[{ text: "Delete", callbackData: "del|9-1" }]],
    });
    expect(await deps.defers.get("9-1")).toMatchObject({ sourceMessageID: 5 });
  });

  it("introduces itself, with the picker for a new user and without it afterwards", async () => {
    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/start"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${startTextNewUser}`));
    const known = await knownUser();
    await routeUpdate(known, say("/start"));
    expect(known.telegram.sent[0]?.text).toBe(startTextReturningUser);
  });

  it("answers /help with the help text for anyone", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("/help"));
    expect(deps.telegram.sent[0]?.text).toBe(helpText);
  });

  it("opens the picker on /changetimezone", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/changetimezone"));
    expect(deps.telegram.sent[0]?.text).toMatch(new RegExp(`^${changeTimezoneIntro}`));
  });

  it("asks for a time zone before listing, and lists for a known user", async () => {
    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/list"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
    const known = await knownUser();
    await known.defers.create(aDefer());
    await routeUpdate(known, say("/list@LetsDeferBot"));
    expect(known.telegram.sent[0]?.text).toBe(
      [
        listHeaderText,
        "#1  call the bank - Friday, 25 December 2026, 6:00:00 PM (18:00:00)",
        listFooterText(1),
      ].join("\n\n"),
    );
  });

  it("answers /mytime with the time in the user's zone, and asks for the zone first otherwise", async () => {
    const known = await knownUser();
    await routeUpdate(known, say("/mytime"));
    expect(known.telegram.sent[0]?.text).toContain("Your time zone: Asia/Kolkata (UTC+05:30)");
    expect(known.telegram.sent[0]?.text).toContain(
      "Tuesday, 22 December 2026, 3:30:00 PM (15:30:00)",
    );

    const fresh = createTestDeps();
    await routeUpdate(fresh, say("/mytime"));
    expect(fresh.telegram.sent[0]?.text).toMatch(new RegExp(`^${needsTimezoneIntro}`));
  });

  it("routes /delete with a number and with all", async () => {
    const deps = await knownUser();
    await routeUpdate(deps, say("/delete 9"));
    expect(deps.telegram.sent[0]?.text).toBe(deferNotFoundText);
    await routeUpdate(deps, say("/delete all"));
    expect(deps.telegram.sent[1]?.text).toBe(noDefersToDeleteText);
  });

  it("routes button presses", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, press("del|9-1"));
    await routeUpdate(deps, press("snooze|9-1"));
    expect(deps.telegram.answers).toEqual([deferNotFoundText, snoozeUnavailableText]);
    await routeUpdate(deps, press("tz|Asia/Kolkata"));
    expect(await deps.users.get(9)).toMatchObject({ timezone: "Asia/Kolkata" });
  });

  it("answers an unknown command with the help text", async () => {
    const deps = createTestDeps();
    await routeUpdate(deps, say("/frobnicate"));
    expect(deps.telegram.sent[0]?.text).toBe(helpText);
  });
});
