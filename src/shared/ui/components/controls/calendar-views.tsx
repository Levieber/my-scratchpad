import { ChevronDownIcon } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import {
  formatLongDate,
  formatMonthYear,
  monthGrid,
  type WeekStart,
  weekdayNames,
} from "@/shared/ui/helpers/calendar";
import { t } from "@/shared/ui/helpers/lang";

import { CalendarHeader } from "./calendar-jump";

export function CalendarDays({
  year,
  month,
  value,
  focused,
  locale,
  weekStart,
  gridRef,
  onStepMonth,
  onOpenMonths,
  onGridKeyDown,
  onFocusDay,
  onSelectDay,
}: {
  year: number;
  month: number;
  value: string;
  focused: string;
  locale: string | undefined;
  weekStart: WeekStart;
  gridRef: RefObject<HTMLTableElement | null>;
  onStepMonth: (delta: number) => void;
  onOpenMonths: () => void;
  onGridKeyDown: (e: KeyboardEvent<HTMLTableElement>) => void;
  onFocusDay: (iso: string) => void;
  onSelectDay: (iso: string) => void;
}) {
  const monthLabel = formatMonthYear(year, month, locale);
  const weekdays = weekdayNames(locale, weekStart);
  const weeks = monthGrid(year, month, weekStart);

  return (
    <>
      <CalendarHeader
        prevLabel={t.calendar.previousMonth}
        nextLabel={t.calendar.nextMonth}
        onPrev={() => onStepMonth(-1)}
        onNext={() => onStepMonth(1)}
        center={
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 font-medium"
            aria-label={t.calendar.chooseMonth(monthLabel)}
            aria-live="polite"
            onClick={onOpenMonths}
          >
            <span>{monthLabel}</span>
            <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </Button>
        }
      />
      <table
        ref={gridRef}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- WAI-ARIA APG date picker uses role="grid" on a semantic table with roving tabindex on day buttons.
        role="grid"
        tabIndex={-1}
        aria-label={monthLabel}
        data-slot="pad-calendar-grid"
        className="w-full border-collapse text-center"
        onKeyDown={onGridKeyDown}
      >
        <thead>
          <tr>
            {weekdays.map((w) => (
              <th
                key={w.long}
                scope="col"
                aria-label={w.long}
                className="py-1 text-xs font-normal text-muted-foreground"
              >
                {w.narrow}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, wi) => (
            <tr key={wi}>
              {week.map((iso, di) =>
                iso === null ? (
                  <td key={`blank-${wi}-${di}`} className="p-0.5" aria-hidden="true" />
                ) : (
                  <td key={iso} className="p-0.5">
                    <Button
                      data-slot="pad-calendar-day"
                      data-date={iso}
                      data-checked={iso === value ? "" : undefined}
                      data-highlighted={iso === focused ? "" : undefined}
                      variant={iso === value ? "default" : "ghost"}
                      size="icon-sm"
                      tabIndex={iso === focused ? 0 : -1}
                      className="font-normal tabular-nums transition-none"
                      aria-label={formatLongDate(iso, locale)}
                      aria-current={iso === value ? "date" : undefined}
                      onFocus={() => onFocusDay(iso)}
                      onClick={() => onSelectDay(iso)}
                    >
                      {Number(iso.slice(8))}
                    </Button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
