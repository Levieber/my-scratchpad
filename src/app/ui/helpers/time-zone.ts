// The time zone this device reads "today" in: its own, or one chosen in Settings. A per-device
// convenience like the theme: storage failing (private mode) means the device's.
import { deviceTimeZone, isTimeZone } from "@/shared/domain/time-zone";
import { Store } from "@/shared/ui/helpers/store";

const KEY = "pad-time-zone";

export const storedZone = () => {
  try {
    const zone = localStorage.getItem(KEY);
    return zone && isTimeZone(zone) ? zone : "";
  } catch {
    return "";
  }
};

/** The zone chosen on this device; empty for the device's own. */
export const chosenTimeZone = new Store<string>(storedZone());
chosenTimeZone.subscribe(() => {
  try {
    localStorage.setItem(KEY, chosenTimeZone.get());
  } catch {}
});

// Cities some engines (Chrome) still list under a former name, so the current one finds them too.
const RENAMED: Partial<Record<string, string>> = {
  "Africa/Asmera": "Asmara",
  "America/Coral_Harbour": "Atikokan",
  "America/Godthab": "Nuuk",
  "Asia/Calcutta": "Kolkata",
  "Asia/Katmandu": "Kathmandu",
  "Asia/Rangoon": "Yangon",
  "Asia/Saigon": "Ho Chi Minh",
  "Atlantic/Faeroe": "Faroe",
  "Europe/Kiev": "Kyiv",
  "Pacific/Enderbury": "Kanton",
  "Pacific/Ponape": "Pohnpei",
  "Pacific/Truk": "Chuuk",
};

/** What finds a zone: its name, the same in words, and its city's current name. */
const searchedBy = (zone: string) =>
  [zone, zone.replaceAll("_", " "), RENAMED[zone] ?? ""].join(" ");

/**
 * The zones to choose from: UTC, which not every engine lists, the engine's, and the chosen one
 * even when the engine no longer lists it by that name.
 */
export const zoneChoices = (chosen: string, listed = Intl.supportedValuesOf("timeZone")) =>
  [...new Set(["UTC", ...listed, ...(chosen ? [chosen] : [])])].map((id) => ({
    id,
    label: id,
    find: searchedBy(id),
  }));

/** The zone dates are read in here: to send with a request, and to show a day by. */
export const timeZone = () => chosenTimeZone.get() || (deviceTimeZone() ?? "UTC");
