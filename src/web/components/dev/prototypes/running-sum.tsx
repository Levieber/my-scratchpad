import { useState } from "react";

import { ChartCard } from "@/web/components/notes/chart-view";
import { Button } from "@/web/components/shell/button";
import { Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { Page, PageHeader, PageSection, PageToolbar } from "@/web/components/shell/page";
import { RailToggle } from "@/web/components/shell/workspace-rail";

import { ledger, monthly } from "./running-sum-data";
import { LedgerTable } from "./running-sum-table";
import type { PrototypeProps } from "./starter";

/** A running balance, row by row and by month (sample data). */
export function RunningSumPrototype({ bare = false }: PrototypeProps) {
  const [sort, setSort] = useState("newest");
  const [currencies, setCurrencies] = useState("one");
  const [phone, setPhone] = useState("scroll");
  const [all, setAll] = useState(false);
  const newest = sort === "newest";
  const two = currencies === "two";
  const ordered = newest ? ledger(two).toReversed() : ledger(two);
  const rows = all ? ordered : ordered.slice(0, 7);
  const start = two ? "" : ", brl 5000";

  return (
    <Page
      width="wide"
      header={<PageHeader leading={bare ? undefined : <RailToggle />} title="Checking account" />}
      toolbar={
        <PageToolbar aria-label="Sketch states">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented aria-label="Sort" value={sort} onValueChange={setSort}>
              <SegmentedItem value="newest">Newest</SegmentedItem>
              <SegmentedItem value="oldest">Oldest</SegmentedItem>
              <SegmentedItem value="none">No sort</SegmentedItem>
            </Segmented>
            <Segmented aria-label="Currencies" value={currencies} onValueChange={setCurrencies}>
              <SegmentedItem value="one">BRL</SegmentedItem>
              <SegmentedItem value="two">BRL + USD</SegmentedItem>
            </Segmented>
            <Segmented aria-label="Phone layout" value={phone} onValueChange={setPhone}>
              <SegmentedItem value="scroll">Scroll</SegmentedItem>
              <SegmentedItem value="stacked">Stacked</SegmentedItem>
            </Segmented>
          </div>
        </PageToolbar>
      }
    >
      <ChartCard
        heading="Balance by month"
        kind="line"
        axis="groups"
        data={monthly(two)}
        nested={false}
      />
      <PageSection id="ledger" title="Ledger" description={`balance = running_sum(amount${start})`}>
        {sort === "none" ? (
          <p role="alert" className="text-caption text-destructive">
            balance: running_sum needs a sort. Sort this view by a property, such as date.
          </p>
        ) : (
          <>
            <LedgerTable
              rows={rows}
              newest={newest}
              stacked={phone === "stacked"}
              onSort={() => setSort(newest ? "oldest" : "newest")}
            />
            {!all && (
              <Button variant="outline" className="mt-2 self-start" onClick={() => setAll(true)}>
                Show more
              </Button>
            )}
          </>
        )}
      </PageSection>
    </Page>
  );
}
