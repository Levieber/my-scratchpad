/** A group key of totals as a heading: `2026-03` as "March 2026", a prefix's value as it is. */
export function parseGroupLabel(
  key: string | null,
  locale: string,
  none: string,
  month: "long" | "short" = "long",
  withYear = true,
): string {
  if (key === null) return none;
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return new Date(`${key}-01T00:00:00Z`).toLocaleDateString(locale, {
    month,
    ...(withYear && { year: "numeric" }),
    timeZone: "UTC",
  });
}
