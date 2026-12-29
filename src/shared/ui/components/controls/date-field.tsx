import { CalendarIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { today } from "@/shared/domain/time-zone";
import { Button } from "@/shared/ui/components/controls/button";
import { FIELD_LOOK } from "@/shared/ui/components/controls/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import {
  addDays,
  addMonths,
  addYears,
  daysInMonth,
  endOfWeek,
  formatIso,
  formatLongDate,
  parseIso,
  startOfWeek,
  type WeekStart,
} from "@/shared/ui/helpers/calendar";
import { locale as appLocale, t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

import { CalendarMonths, CalendarYears } from "./calendar-jump";
import { CalendarDays } from "./calendar-views";

type CalendarView = "days" | "months" | "years";

export type DateFieldProps = {
  label: string;
  value: string;
  onValueChange: (iso: string) => void;
  /** The IANA zone whose today it opens on without a value. The value is a day, which has none. */
  timeZone: string;
  /** BCP 47 locale tag for weekday, month, and date formatting (defaults to the app's). */
  locale?: string | undefined;
  /** First day of the week (0 = Sunday .. 6 = Saturday). Defaults to Sunday (`0`). */
  weekStart?: WeekStart | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
  className?: string | undefined;
};

/**
 * Custom calendar date field behind a `shared/ui/components/` contract: consistent across browsers, a value is a
 * day, so time zones never shift it, with full keyboard grid navigation, quick month/year
 * switching, and locale/week-start hooks.
 */
export function DateField({
  label,
  value,
  onValueChange,
  timeZone,
  locale = appLocale,
  weekStart = 0,
  placeholder = t.calendar.pickDate,
  disabled = false,
  invalid = false,
  className,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<CalendarView>("days");
  const opensOn = () => (parseIso(value) ? value : today(timeZone));
  const [focused, setFocused] = useState(opensOn);
  const focusPendingRef = useRef(false);
  const gridRef = useRef<HTMLTableElement | null>(null);

  const active = parseIso(focused) ?? parseIso(today(timeZone))!;
  const { year, month, day } = active;

  useEffect(() => {
    if (!open || view !== "days" || !focusPendingRef.current) return;
    focusPendingRef.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [open, view, focused]);

  const moveFocus = (next: string, focusButton = true) => {
    focusPendingRef.current = focusButton;
    setFocused(next);
  };

  const setYearMonth = (nextYear: number, nextMonth: number, focusButton = false) => {
    const clampedDay = Math.min(day, daysInMonth(nextYear, nextMonth));
    focusPendingRef.current = focusButton;
    setFocused(formatIso(nextYear, nextMonth, clampedDay));
  };

  const onGridKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    const moves: Record<string, string | undefined> = {
      ArrowRight: addDays(focused, 1),
      ArrowLeft: addDays(focused, -1),
      ArrowDown: addDays(focused, 7),
      ArrowUp: addDays(focused, -7),
      Home: startOfWeek(focused, weekStart),
      End: endOfWeek(focused, weekStart),
      PageUp: e.shiftKey ? addYears(focused, -1) : addMonths(focused, -1),
      PageDown: e.shiftKey ? addYears(focused, 1) : addMonths(focused, 1),
    };
    const next = moves[e.key];
    if (!next) return;
    e.preventDefault();
    moveFocus(next);
  };

  const shownDate = parseIso(value) ? formatLongDate(value, locale) : "";

  return (
    <Popover
      open={open && !disabled}
      onOpenChange={(next) => {
        if (disabled) return;
        setOpen(next);
        if (next) {
          setView("days");
          setFocused(opensOn());
        }
      }}
    >
      <PopoverTrigger
        data-slot="pad-date-field"
        disabled={disabled}
        render={
          <Button
            data-disabled={disabled ? "" : undefined}
            variant="outline"
            disabled={disabled}
            aria-invalid={invalid || undefined}
            className={cn(
              "h-9 min-w-0 justify-start font-normal tabular-nums",
              FIELD_LOOK,
              !shownDate && "text-muted-foreground",
              className,
            )}
            aria-label={t.calendar.field(label, shownDate)}
          />
        }
      >
        <CalendarIcon aria-hidden="true" className="text-muted-foreground" />
        <span className="truncate">{shownDate || placeholder}</span>
      </PopoverTrigger>
      <PopoverContent
        data-slot="pad-calendar"
        aria-label={t.calendar.popup(label)}
        className="w-72 gap-2 p-3"
      >
        {view === "days" && (
          <CalendarDays
            year={year}
            month={month}
            value={value}
            focused={focused}
            locale={locale}
            weekStart={weekStart}
            gridRef={gridRef}
            onStepMonth={(delta) => moveFocus(addMonths(focused, delta), false)}
            onOpenMonths={() => setView("months")}
            onGridKeyDown={onGridKeyDown}
            onFocusDay={setFocused}
            onSelectDay={(iso) => {
              onValueChange(iso);
              setOpen(false);
            }}
          />
        )}
        {view === "months" && (
          <CalendarMonths
            year={year}
            month={month}
            locale={locale}
            onStepYear={(delta) => setYearMonth(year + delta, month)}
            onOpenYears={() => setView("years")}
            onSelectMonth={(nextMonth) => {
              setYearMonth(year, nextMonth, true);
              setView("days");
            }}
          />
        )}
        {view === "years" && (
          <CalendarYears
            year={year}
            onStepBlock={(delta) => setYearMonth(year + delta, month)}
            onSelectYear={(nextYear) => {
              setYearMonth(nextYear, month);
              setView("months");
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
