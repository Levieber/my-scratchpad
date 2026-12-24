import { t } from "@/shared/ui/helpers/lang";

// A browser's name for the list of signed-in devices, read from its User-Agent. Each entry is
// looked for in order: Edge and Opera also say Chrome, and Chrome also says Safari.
const BROWSERS = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/(Firefox|FxiOS)\//, "Firefox"],
  [/(Chrome|CriOS)\//, "Chrome"],
  [/Safari\//, "Safari"],
] as const;

// Android also says Linux, and an iPhone says it is like a Mac.
const SYSTEMS = [
  [/Android/, "Android"],
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
] as const;

export function deviceOf(userAgent: string): {
  browser: string | undefined;
  system: string | undefined;
} {
  return {
    browser: BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1],
    system: SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1],
  };
}

/** What the list of devices calls one: browser on system, whichever of them is known. */
export const nameOf = (userAgent: string) => {
  const { browser, system } = deviceOf(userAgent);
  if (browser && system) return t.settings.deviceOn(browser, system);
  return browser ?? system ?? t.settings.unknownDevice;
};
