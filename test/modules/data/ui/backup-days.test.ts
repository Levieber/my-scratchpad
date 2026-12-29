import { describe, expect, test } from "bun:test";

import type { Backup } from "@/modules/data/domain/backups";
import { ALL_KEPT_DAYS, DAILY_KEPT_DAYS, keptAs } from "@/modules/data/domain/backups";
import { prunable } from "@/modules/data/server/backups";
import { byDay, dayName, inUtc, startAt } from "@/modules/data/ui/helpers/backup-days";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2027-06-15T12:00:00Z");

/** One taken at `hour` of a day of June or before it, in UTC. */
const at = (day: number, hour: number): Backup => ({
  name: `${day}-${hour}`,
  taken_at: new Date(Date.UTC(2027, 5, day, hour)).toISOString(),
  bytes: 1,
});

describe("the days of the backups", () => {
  const days = byDay([at(15, 11), at(15, 5), at(14, 23), at(10, 0)], "UTC");

  test("are each with all of its backups and none left empty", () => {
    expect(days.map((d) => [d.day, d.backups.map((b) => b.name)])).toEqual([
      ["2027-06-15", ["15-11", "15-5"]],
      ["2027-06-14", ["14-23"]],
      ["2027-06-10", ["10-0"]],
    ]);
    expect(byDay([], "UTC")).toEqual([]);
  });

  test("are those of the zone asked for, whatever this computer's is", () => {
    const late = [at(15, 2), at(14, 23)];
    const daysIn = (zone: string) => byDay(late, zone).map((d) => d.day);
    expect(daysIn("UTC")).toEqual(["2027-06-15", "2027-06-14"]);
    expect(daysIn("America/Sao_Paulo")).toEqual(["2027-06-14"]);
    expect(daysIn("Asia/Tokyo")).toEqual(["2027-06-15"]);
  });

  test("a chosen day opens at it, or at the closest one after it", () => {
    const opened = (day: string) => days[startAt(days, day)]?.day;
    expect(opened("2027-06-14")).toBe("2027-06-14");
    expect(opened("2027-06-12")).toBe("2027-06-14");
    expect(opened("2027-07-01")).toBe("2027-06-15");
    expect(opened("2026-01-01")).toBe("2027-06-10");
    expect(startAt([], "2027-06-12")).toBe(0);
  });

  test("the server's time has its date only when that is another day, and is left out in UTC", () => {
    const taken = "2027-09-01T01:19:00Z";
    expect(inUtc("America/Sao_Paulo", taken)).toMatch(/^Sep 1, 1:19\sAM UTC$/);
    expect(inUtc("Europe/Paris", taken)).toMatch(/^1:19\sAM UTC$/);
    expect(inUtc("UTC", taken)).toBeUndefined();
    expect(inUtc("Europe/London", "2027-01-01T01:19:00Z")).toBeUndefined();
  });

  test("a date has its year only when it isn't this one", () => {
    expect(dayName("2027-06-15", "2027-06-15")).toBe("Today");
    expect(dayName("2027-06-14", "2027-06-15")).not.toContain("2027");
    expect(dayName("2026-06-14", "2027-06-15")).toContain("2026");
  });
});

test("what the list says of a backup's age is what the server's pruning does", () => {
  const all = Array.from({ length: 1200 }, (_, i): Backup => {
    const taken_at = new Date(NOW - i * 6 * HOUR).toISOString();
    return { name: taken_at, taken_at, bytes: 1 };
  });
  const dropped = new Set(prunable(all, NOW));
  const kept = all.filter((b) => !dropped.has(b));
  const under = (rule: string) => kept.filter((b) => keptAs(b.taken_at, NOW) === rule);
  const utc = (length: number) => (b: Backup) => b.taken_at.slice(0, length);

  expect(under("all")).toHaveLength(ALL_KEPT_DAYS * 4 + 1);
  for (const [rule, length] of [
    ["daily", 10],
    ["monthly", 7],
  ] as const) {
    const periods = under(rule).map(utc(length));
    expect(periods.length).toBeGreaterThan(5);
    expect(new Set(periods).size).toBe(periods.length);
  }
  const oldestDaily = Date.parse(under("daily").at(-1)!.taken_at);
  expect(NOW - oldestDaily).toBeGreaterThan((DAILY_KEPT_DAYS - 2) * DAY);
});
