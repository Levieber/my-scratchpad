import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import { IconButton } from "@/web/components/shell/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { cn } from "@/web/lib/utils";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/** A calendar day as `YYYY-MM-DD`, in UTC so no device's zone moves it. */
const isoOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const timeOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** The narrow weekday names, Sunday first (January 4, 2026 was a Sunday). */
const weekday = (d: number) =>
  new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" }).format(
    Date.UTC(2026, 0, 4 + d),
  );

const longDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" }).format(timeOf(iso));

/**
 * A date as a button that opens a month calendar: the day is picked with a click or Enter, and
 * the popup closes. Built here, not the platform's date input, so it looks and works the same on
 * every browser and device.
 */
export function DateField({
  label,
  value,
  onValueChange,
  className,
}: {
  label: string;
  value: string;
  onValueChange: (iso: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (value || isoOf(Date.now())).slice(0, 7));
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const first = Date.UTC(year, mon - 1, 1);
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const shift = (by: number) => {
    const d = new Date(Date.UTC(year, mon - 1 + by, 1));
    setMonth(isoOf(d.getTime()).slice(0, 7));
  };
  const monthName = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(first);
  const cells: (string | null)[] = [
    ...Array.from({ length: new Date(first).getUTCDay() }, () => null),
    ...Array.from({ length: days }, (_, i) => isoOf(first + i * 86_400_000)),
  ];

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMonth((value || isoOf(Date.now())).slice(0, 7));
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={cn(
              "h-9 min-w-0 justify-start rounded-md border-input bg-transparent font-normal tabular-nums shadow-xs dark:bg-input/15",
              className,
            )}
            aria-label={`${label}: ${value ? longDate(value) : "no date"}, change`}
          />
        }
      >
        <CalendarIcon aria-hidden="true" className="text-muted-foreground" />
        <span className="truncate">{value ? longDate(value) : "Pick a date"}</span>
      </PopoverTrigger>
      <PopoverContent aria-label={`${label}, calendar`} className="w-72 gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <IconButton label="Previous month" size="icon-sm" onClick={() => shift(-1)}>
            <ChevronLeftIcon />
          </IconButton>
          <span className="text-sm font-medium" aria-live="polite">
            {monthName}
          </span>
          <IconButton label="Next month" size="icon-sm" onClick={() => shift(1)}>
            <ChevronRightIcon />
          </IconButton>
        </div>
        <section aria-label={monthName} className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAYS.map((d) => (
            <span key={d} aria-hidden="true" className="py-1 text-xs text-muted-foreground">
              {weekday(d)}
            </span>
          ))}
          {cells.map((iso, i) =>
            iso === null ? (
              <span key={`blank-${i}`} aria-hidden="true" />
            ) : (
              <Button
                key={iso}
                variant={iso === value ? "default" : "ghost"}
                size="icon-sm"
                className="font-normal tabular-nums"
                aria-label={longDate(iso)}
                aria-current={iso === value ? "date" : undefined}
                onClick={() => {
                  onValueChange(iso);
                  setOpen(false);
                }}
              >
                {Number(iso.slice(8))}
              </Button>
            ),
          )}
        </section>
      </PopoverContent>
    </Popover>
  );
}
