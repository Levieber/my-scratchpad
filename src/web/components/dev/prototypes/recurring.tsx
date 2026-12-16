import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/web/components/shell/button";
import { MetaBadge } from "@/web/components/shell/meta-badge";
import { Page, PageHeader, PageSection } from "@/web/components/shell/page";
import { Row } from "@/web/components/shell/row";
import { RailToggle } from "@/web/components/shell/workspace-rail";

import type { PrototypeProps } from "./starter";

const MADE = [
  { id: "m1", title: "Rent 2026-03-01", when: "1 Mar" },
  { id: "m2", title: "Rent 2026-02-01", when: "1 Feb" },
  { id: "m3", title: "Rent 2026-01-01", when: "1 Jan" },
];

const FIELDS = [
  ["Repeats", "Monthly"],
  ["Until", "No end date"],
  ["Time zone", "America/Sao_Paulo"],
  ["Made under", "Finances"],
] as const;

/**
 * Prototype for the recurring-notes screen: a template note's Recurring section with its next
 * date and the two actions, "Create now" (makes the note now, moves next on) and "Skip next"
 * (only moves next on). Made-up data; remove with the feature's real screen.
 */
export function RecurringPrototype({ bare = false }: PrototypeProps) {
  const [next, setNext] = useState("Wed 1 Apr 2026");
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Rent {{date}}"
          actions={[]}
          onAction={() => {}}
        />
      }
    >
      <div className="flex flex-wrap gap-1.5">
        {["kind:template", "every:monthly", "next:2026-04-01", "amount:-1800"].map((t) => (
          <MetaBadge key={t} variant="muted">
            {t}
          </MetaBadge>
        ))}
      </div>
      <PageSection
        id="recurring"
        title="Recurring"
        description="Makes a note from this template on each date. Trash the template to pause it."
      >
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Next note</dt>
            <dd className="font-semibold">{next}</dd>
            {FIELDS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="wrap-anywhere">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              className="max-sm:flex-1"
              onClick={() => toast("Made “Rent 2026-04-01” under Finances")}
            >
              Create now
            </Button>
            <Button
              variant="outline"
              className="max-sm:flex-1"
              onClick={() => setNext("Fri 1 May 2026")}
            >
              Skip next
            </Button>
          </div>
          <p className="text-caption text-muted-foreground">
            Create now makes “Rent 2026-04-01” under Finances and moves the next date to 1 May. Skip
            next only moves the date.
          </p>
        </div>
      </PageSection>
      <PageSection id="made" title="Made by this schedule">
        <div className="flex flex-col gap-1">
          {MADE.map((m) => (
            <Row key={m.id} className="flex items-center justify-between gap-2 p-2.5">
              <span className="min-w-0 truncate">{m.title}</span>
              <span className="flex-none text-xs text-muted-foreground tabular-nums">{m.when}</span>
            </Row>
          ))}
        </div>
      </PageSection>
    </Page>
  );
}
