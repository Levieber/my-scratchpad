// Locates the system Chrome/Chromium executable (no browser download).
import { existsSync } from "node:fs";

const CANDIDATES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];

/** The system Chrome executable path, or CHROME, or null when none is installed. */
export function findChrome(env: Record<string, string | undefined> = process.env): string | null {
  return (
    [env["CHROME"], ...CANDIDATES.map((name) => Bun.which(name))].find(
      (path): path is string => Boolean(path) && existsSync(path!),
    ) ?? null
  );
}
