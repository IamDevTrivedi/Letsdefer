import { ZONES_PER_PAGE } from "../config/settings.ts";

export type ZonePage = {
  pageIndex: number;
  pageCount: number;
  zoneNames: string[];
};

const MODERN_ZONE_NAMES: Readonly<Record<string, string>> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Godthab": "America/Nuuk",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

const TIME_ZONES: readonly string[] = [
  ...new Set(Intl.supportedValuesOf("timeZone").map((zone) => MODERN_ZONE_NAMES[zone] ?? zone)),
].sort();

export function listTimeZones(): string[] {
  return [...TIME_ZONES];
}

export function getZonePage(
  pageIndex: number,
  zones: readonly string[] = TIME_ZONES,
): ZonePage | undefined {
  const pageCount = Math.ceil(zones.length / ZONES_PER_PAGE);
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
    return undefined;
  }
  const start = pageIndex * ZONES_PER_PAGE;
  return {
    pageIndex,
    pageCount,
    zoneNames: zones.slice(start, start + ZONES_PER_PAGE),
  };
}
