import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { monthNames, yearRange } from "@/shared/ui/helpers/calendar";
import { t } from "@/shared/ui/helpers/lang";

export function CalendarHeader({
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
  center,
}: {
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  center: ReactNode;
}) {
  return (
    <div data-slot="pad-calendar-header" className="flex items-center justify-between gap-1">
      <IconButton label={prevLabel} size="icon-sm" onClick={onPrev}>
        <ChevronLeftIcon />
      </IconButton>
      {center}
      <IconButton label={nextLabel} size="icon-sm" onClick={onNext}>
        <ChevronRightIcon />
      </IconButton>
    </div>
  );
}

export function CalendarMonths({
  year,
  month,
  locale,
  onStepYear,
  onOpenYears,
  onSelectMonth,
}: {
  year: number;
  month: number;
  locale: string | undefined;
  onStepYear: (delta: number) => void;
  onOpenYears: () => void;
  onSelectMonth: (nextMonth: number) => void;
}) {
  return (
    <div data-slot="pad-calendar-months" className="flex flex-col gap-2">
      <CalendarHeader
        prevLabel={t.calendar.previousYear}
        nextLabel={t.calendar.nextYear}
        onPrev={() => onStepYear(-1)}
        onNext={() => onStepYear(1)}
        center={
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 font-medium tabular-nums"
            aria-label={t.calendar.chooseYear(year)}
            onClick={onOpenYears}
          >
            <span>{year}</span>
            <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </Button>
        }
      />
      <div className="grid grid-cols-3 gap-1">
        {monthNames(locale).map((m) => (
          <Button
            key={m.month}
            data-checked={m.month === month ? "" : undefined}
            variant={m.month === month ? "default" : "ghost"}
            size="sm"
            className="font-normal transition-none"
            aria-label={`${m.long} ${year}`}
            onClick={() => onSelectMonth(m.month)}
          >
            {m.short}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function CalendarYears({
  year,
  onStepBlock,
  onSelectYear,
}: {
  year: number;
  onStepBlock: (delta: number) => void;
  onSelectYear: (nextYear: number) => void;
}) {
  const years = yearRange(year);
  return (
    <div data-slot="pad-calendar-years" className="flex flex-col gap-2">
      <CalendarHeader
        prevLabel={t.calendar.previousYears}
        nextLabel={t.calendar.nextYears}
        onPrev={() => onStepBlock(-12)}
        onNext={() => onStepBlock(12)}
        center={
          <span className="text-sm font-medium tabular-nums">
            {years[0]}–{years[years.length - 1]}
          </span>
        }
      />
      <div className="grid grid-cols-3 gap-1">
        {years.map((y) => (
          <Button
            key={y}
            data-checked={y === year ? "" : undefined}
            variant={y === year ? "default" : "ghost"}
            size="sm"
            className="font-normal tabular-nums transition-none"
            onClick={() => onSelectYear(y)}
          >
            {y}
          </Button>
        ))}
      </div>
    </div>
  );
}
