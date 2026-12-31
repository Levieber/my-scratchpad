// Stops a script before it runs on a Bun older than `package.json`'s `packageManager`: older
// versions lack built-in commands such as `bun lint` and `bun fmt` and can recurse into the
// script of the same name.
import { packageManager } from "@package";

/** The Bun version pinned in `packageManager` (`bun@1.5.0`), or null when it names another. */
export function requiredBun(manager: string | undefined): string | null {
  return /^bun@(.+)$/.exec(manager ?? "")?.[1] ?? null;
}

/** The error message when `current` is older than `required`, or null when it meets it. */
export function bunVersionError(current: string, required: string): string | null {
  if (Bun.semver.order(current, required) >= 0) return null;
  return `This repository needs Bun ${required} or newer (package.json's packageManager); this is Bun ${current}. Upgrade Bun and try again.`;
}

/** Exits with status 1 when this Bun is older than `packageManager`. */
export function requireBun(current = Bun.version, manager = packageManager): void {
  const required = requiredBun(manager);
  if (!required) return;
  const error = bunVersionError(current, required);
  if (!error) return;
  console.error(error);
  process.exit(1);
}

if (import.meta.main) requireBun();
