// A calendar day has no time zone, and a moment is on a different one in each: the day of now is
// always asked with the zone it is for.

// Kept by zone: a property's history asks for a day once for each of its changes, and making a
// formatter costs far more than using one. Only a zone that exists gets one.
const formatters = new Map<string, Intl.DateTimeFormat>();
const formatIn = (timeZone: string) => {
  let known = formatters.get(timeZone);
  if (!known)
    formatters.set(
      timeZone,
      (known = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })),
    );
  return known;
};

export function isTimeZone(timeZone: string): boolean {
  try {
    formatIn(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The day it is at `now` in the time zone `timeZone` (an IANA name isTimeZone accepts). */
export function dayIn(timeZone: string, now: number): string {
  const parts = Object.fromEntries(
    formatIn(timeZone)
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}`;
}

/** The day it is now in `timeZone`. */
export const today = (timeZone: string) => dayIn(timeZone, Date.now());

/** This device's time zone, for the clients to send; undefined when it has none to name. */
export function deviceTimeZone(): string | undefined {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isTimeZone(zone) ? zone : undefined;
}
