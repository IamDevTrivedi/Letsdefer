import { describe, expect, it } from "vitest";
import { zonePickerTitle, zoneSet, zoneSetWelcome } from "../bot/messages.ts";
import { ZONES_PER_PAGE } from "../config/settings.ts";
import type { CallbackQuery } from "../telegram/types.ts";
import { createTestDeps } from "../test-support/fakes.ts";
import { buildZoneKeyboard, handleZoneCallback, sendZonePicker } from "./picker.ts";
import { getZonePage, listTimeZones, type ZonePage } from "./zones.ts";

const pageOf = (index: number): ZonePage => {
  const page = getZonePage(index);
  if (!page) throw new Error(`no page ${index}`);
  return page;
};
const press = (data: string, from = 9): CallbackQuery => ({
  id: `q-${data}`,
  from: { id: from },
  message: { messageId: 5, chat: { id: 9, type: "private" } },
  data,
});

describe("buildZoneKeyboard", () => {
  it("lays a page out in rows of three, then Prev, a page label and Next", () => {
    const keyboard = buildZoneKeyboard(pageOf(0));
    expect(keyboard[0]).toEqual(
      listTimeZones()
        .slice(0, 3)
        .map((zone) => ({ text: zone, callbackData: `tz|${zone}` })),
    );
    expect(keyboard.flat()).toHaveLength(ZONES_PER_PAGE + 2);
    expect(keyboard.at(-1)).toEqual([
      { text: `Page 1 of ${pageOf(0).pageCount}`, callbackData: "tzp|0" },
      { text: "Next", callbackData: "tzp|1" },
    ]);
  });

  it("adds Prev from the second page and drops Next on the last", () => {
    const last = pageOf(0).pageCount - 1;
    expect(buildZoneKeyboard(pageOf(1)).at(-1)).toEqual([
      { text: "Prev", callbackData: "tzp|0" },
      { text: `Page 2 of ${pageOf(0).pageCount}`, callbackData: "tzp|1" },
      { text: "Next", callbackData: "tzp|2" },
    ]);
    expect(buildZoneKeyboard(pageOf(last)).at(-1)).toEqual([
      { text: "Prev", callbackData: `tzp|${last - 1}` },
      { text: `Page ${last + 1} of ${pageOf(0).pageCount}`, callbackData: `tzp|${last}` },
    ]);
  });

  it("keeps every callback within Telegram's 64-byte limit", () => {
    for (const page of Array.from({ length: pageOf(0).pageCount }, (_, index) => pageOf(index))) {
      for (const button of buildZoneKeyboard(page).flat()) {
        expect(Buffer.byteLength(button.callbackData)).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe("sendZonePicker", () => {
  it("sends the intro, the first page title and the keyboard", async () => {
    const deps = createTestDeps();
    await sendZonePicker(deps, 9, "INTRO");
    expect(deps.telegram.sent[0]).toEqual({
      chatID: 9,
      text: `INTRO\n${zonePickerTitle(1, pageOf(0).pageCount)}`,
      keyboard: buildZoneKeyboard(pageOf(0)),
    });
  });
});

describe("handleZoneCallback", () => {
  it("returns false for a callback that is not about time zones", async () => {
    expect(await handleZoneCallback(createTestDeps(), press("del|abc"))).toBe(false);
  });

  it("saves a chosen zone and welcomes a new user", async () => {
    const deps = createTestDeps();
    expect(await handleZoneCallback(deps, press("tz|Asia/Kolkata"))).toBe(true);
    expect(await deps.users.get(9)).toEqual({
      telegramID: 9,
      timezone: "Asia/Kolkata",
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
    expect(deps.telegram.edits[0]).toEqual({
      chatID: 9,
      messageID: 5,
      text: zoneSetWelcome("Asia/Kolkata"),
    });
    expect(deps.telegram.answers).toEqual(["Time zone set"]);
  });

  it("tells an existing user that only new defers change", async () => {
    const deps = createTestDeps();
    await deps.users.upsertTimezone(9, "Asia/Kathmandu", "2026-12-22T10:00:00.000Z");
    await handleZoneCallback(deps, press("tz|Asia/Kolkata"));
    expect(deps.telegram.edits[0]?.text).toBe(zoneSet("Asia/Kolkata"));
  });

  it("refuses a zone that is not on the list", async () => {
    const deps = createTestDeps();
    await handleZoneCallback(deps, press("tz|Mars/Olympus_Mons"));
    expect(await deps.users.get(9)).toBeUndefined();
    expect(deps.telegram.answers).toEqual(["Unknown time zone"]);
  });

  it("turns to the requested page and ignores a page that does not exist", async () => {
    const deps = createTestDeps();
    await handleZoneCallback(deps, press("tzp|1"));
    expect(deps.telegram.edits[0]).toEqual({
      chatID: 9,
      messageID: 5,
      text: zonePickerTitle(2, pageOf(0).pageCount),
      keyboard: buildZoneKeyboard(pageOf(1)),
    });
    await handleZoneCallback(deps, press("tzp|9999"));
    expect(deps.telegram.edits).toHaveLength(1);
  });

  it("answers with a hint when the callback carries no message to edit", async () => {
    const deps = createTestDeps();
    const orphan: CallbackQuery = { id: "q-orphan", from: { id: 9 }, data: "tzp|1" };
    expect(await handleZoneCallback(deps, orphan)).toBe(true);
    expect(deps.telegram.answers).toEqual(["Send /changetimezone to pick a time zone."]);
    expect(deps.telegram.edits).toEqual([]);
  });
});
