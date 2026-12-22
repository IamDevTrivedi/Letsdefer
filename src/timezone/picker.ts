import type { Deps } from "../bot/deps.ts";
import { zonePickerTitle, zoneSet, zoneSetWelcome } from "../bot/messages.ts";
import { ZONES_PER_ROW } from "../config/settings.ts";
import type { CallbackQuery, InlineKeyboard } from "../telegram/types.ts";
import { getZonePage, listTimeZones, type ZonePage } from "./zones.ts";

export const ZONE_CALLBACK_PREFIX = "tz|";
export const ZONE_PAGE_CALLBACK_PREFIX = "tzp|";

const VALID_ZONES = new Set(listTimeZones());

export function buildZoneKeyboard(page: ZonePage): InlineKeyboard {
  const rows: InlineKeyboard = [];
  for (let i = 0; i < page.zoneNames.length; i += ZONES_PER_ROW) {
    rows.push(
      page.zoneNames.slice(i, i + ZONES_PER_ROW).map((zone) => ({
        text: zone,
        callbackData: `${ZONE_CALLBACK_PREFIX}${zone}`,
      })),
    );
  }

  const nav: InlineKeyboard[number] = [];
  if (page.pageIndex > 0) {
    nav.push({
      text: "Prev",
      callbackData: `${ZONE_PAGE_CALLBACK_PREFIX}${page.pageIndex - 1}`,
    });
  }
  nav.push({
    text: `Page ${page.pageIndex + 1} of ${page.pageCount}`,
    callbackData: `${ZONE_PAGE_CALLBACK_PREFIX}${page.pageIndex}`,
  });
  if (page.pageIndex < page.pageCount - 1) {
    nav.push({
      text: "Next",
      callbackData: `${ZONE_PAGE_CALLBACK_PREFIX}${page.pageIndex + 1}`,
    });
  }
  rows.push(nav);

  return rows;
}

export async function sendZonePicker(
  deps: Pick<Deps, "telegram">,
  chatID: number,
  intro: string,
): Promise<void> {
  const page = getZonePage(0);
  if (!page) {
    throw new Error("Time zone list is empty");
  }
  await deps.telegram.sendMessage(
    chatID,
    `${intro}\n${zonePickerTitle(1, page.pageCount)}`,
    buildZoneKeyboard(page),
  );
}

export async function handleZoneCallback(deps: Deps, query: CallbackQuery): Promise<boolean> {
  const data = query.data;
  if (
    !data ||
    (!data.startsWith(ZONE_CALLBACK_PREFIX) && !data.startsWith(ZONE_PAGE_CALLBACK_PREFIX))
  ) {
    return false;
  }

  if (!query.message) {
    await deps.telegram.answerCallbackQuery(query.id, "Send /changetimezone to pick a time zone.");
    return true;
  }

  const { chat, messageId } = query.message;

  if (data.startsWith(ZONE_PAGE_CALLBACK_PREFIX)) {
    const rawPage = data.slice(ZONE_PAGE_CALLBACK_PREFIX.length);
    const page = rawPage === "" ? undefined : getZonePage(Number(rawPage));
    if (!page) {
      return true;
    }
    await deps.telegram.editMessageText(
      chat.id,
      messageId,
      zonePickerTitle(page.pageIndex + 1, page.pageCount),
      buildZoneKeyboard(page),
    );
    return true;
  }

  const zone = data.slice(ZONE_CALLBACK_PREFIX.length);
  if (!VALID_ZONES.has(zone)) {
    await deps.telegram.answerCallbackQuery(query.id, "Unknown time zone");
    return true;
  }

  const existing = await deps.users.get(query.from.id);
  await deps.users.upsertTimezone(query.from.id, zone, new Date(deps.now()).toISOString());
  await deps.telegram.editMessageText(
    chat.id,
    messageId,
    existing ? zoneSet(zone) : zoneSetWelcome(zone),
  );
  await deps.telegram.answerCallbackQuery(query.id, "Time zone set");
  return true;
}
