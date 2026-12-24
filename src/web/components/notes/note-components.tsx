// Renders registered note components in the PWA Read view, and the placeholders a shared page's
// body holds in their place. Exhaustively keyed by `ComponentName` from the shared registry
// (`src/modules/blocks/domain/components.ts`), so adding a component to the registry requires adding its renderer
// here.
import type { ReactNode } from "react";

import type { ComponentName, ParsedComponent } from "@/modules/blocks/domain/components";
import type { SharedPlaceholder } from "@/modules/blocks/domain/shared-placeholders";
import { LiveChartCard, SharedChartCard } from "@/web/components/notes/chart-card";
import { ComponentErrorCallout } from "@/web/components/notes/component-error";
import { EmbeddedView } from "@/web/components/notes/embedded-view";
import { FormCard } from "@/web/components/notes/form-card";
import { HistoryCard, SharedHistoryCard } from "@/web/components/notes/history-card";
import { InputCard } from "@/web/components/notes/input-card";
import { ProgressCard, SharedProgressCard } from "@/web/components/notes/progress-card";
import { SharedStatCard, StatCard } from "@/web/components/notes/stat-card";
import { SharedTotalCard, TotalCard } from "@/web/components/notes/total-card";
import { SharedEmbed } from "@/web/components/share/shared-embed";
import type { SharedNote } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import type { RenderedBlock } from "@/web/lib/note-markdown";
import { cn } from "@/web/lib/utils";

type ComponentContext = { canEdit: boolean; noteId: string };

type RendererMap = {
  [K in ComponentName]: (
    component: Extract<ParsedComponent, { type: K }>,
    context: ComponentContext,
    nested: boolean,
  ) => ReactNode;
};

/** The grid a `pad-row` lays its items in; wider cards when one of them lists or tabulates. */
function Row({
  hasView,
  onlyInputs,
  children,
}: {
  hasView: boolean;
  onlyInputs: boolean;
  children: ReactNode;
}) {
  return (
    <section
      data-slot="pad-row"
      aria-label={t.components.rowRegion}
      className={cn(
        onlyInputs ? "my-3 flex flex-wrap gap-x-3 gap-y-2" : "my-3 grid grid-cols-1 gap-3",
        !onlyInputs &&
          (hasView
            ? "wide:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]"
            : "wide:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]"),
      )}
    >
      {children}
    </section>
  );
}

const RENDERERS: RendererMap = {
  "pad-view": (component, _context, nested) => (
    <EmbeddedView embed={component.data} nested={nested} />
  ),
  "pad-stat": (component, _context, nested) => <StatCard stat={component.data} nested={nested} />,
  "pad-total": (component, _context, nested) => (
    <TotalCard total={component.data} nested={nested} />
  ),
  "pad-progress": (component, _context, nested) => (
    <ProgressCard goal={component.data} nested={nested} />
  ),
  "pad-history": (component, context, nested) => (
    <HistoryCard history={component.data} host={context.noteId} nested={nested} />
  ),
  "pad-chart": (component, context, nested) => (
    <LiveChartCard chart={component.data} host={context.noteId} nested={nested} />
  ),
  // Entries are written by people who can write, so a read-only note shows the code.
  "pad-form": (component, context, nested) =>
    context.canEdit && context.noteId ? (
      <FormCard form={component.data} host={context.noteId} nested={nested} />
    ) : null,
  "pad-input": (component, _context, nested) => (
    <InputCard input={component.data} nested={nested} />
  ),
  "pad-row": (component, context) => (
    <Row
      hasView={component.data.items.some((item) =>
        ["pad-view", "pad-history", "pad-chart"].includes(item.type),
      )}
      onlyInputs={component.data.items.every((item) => item.type === "pad-input")}
    >
      {component.data.items.map((item, i) => (
        <div key={i} className="min-w-0">
          {renderParsed(item, context, true)}
        </div>
      ))}
    </Row>
  ),
};

function renderParsed(
  component: ParsedComponent,
  context: ComponentContext,
  nested: boolean,
): ReactNode {
  const render = RENDERERS[component.type] as (
    c: ParsedComponent,
    ctx: ComponentContext,
    isNested: boolean,
  ) => ReactNode;
  return render(component, context, nested);
}

/** Component renderer for the PWA Read view. */
export const renderLiveComponent = (canEdit: boolean, noteId: string) => {
  const context: ComponentContext = { canEdit, noteId };
  return (block: RenderedBlock): ReactNode => {
    if (block.status === "ok") return renderParsed(block.component, context, false);
    // Only editors see why a block failed to parse; the others see the plain code block.
    if (block.status === "error" && canEdit)
      return <ComponentErrorCallout name={block.name} errors={block.errors} />;
    return null;
  };
};

// What the server resolved for a component, by its `ref`; one that isn't there shows as empty.
function sharedLeaf(note: SharedNote, ref: number, nested: boolean): ReactNode {
  const view = note.embeds.find((e) => e.ref === ref);
  if (view) return <SharedEmbed found={view} nested={nested} />;
  const stat = note.stats.find((e) => e.ref === ref);
  if (stat) return <SharedStatCard found={stat} nested={nested} />;
  const total = note.totals?.find((e) => e.ref === ref);
  if (total) return <SharedTotalCard found={total} nested={nested} />;
  const goal = note.progress?.find((e) => e.ref === ref);
  if (goal) return <SharedProgressCard found={goal} nested={nested} />;
  const history = note.histories?.find((e) => e.ref === ref);
  if (history) return <SharedHistoryCard found={history} nested={nested} />;
  const chart = note.charts?.find((e) => e.ref === ref);
  if (chart) return <SharedChartCard found={chart} nested={nested} />;
  return null;
}

function sharedPlaceholder(note: SharedNote, p: SharedPlaceholder): ReactNode {
  if (p.kind === "hidden") return <></>;
  if (p.kind !== "row") return sharedLeaf(note, p.ref, false) ?? <></>;
  return (
    <Row
      onlyInputs={false}
      hasView={p.refs.some((ref) =>
        [...note.embeds, ...(note.histories ?? []), ...(note.charts ?? [])].some(
          (e) => e.ref === ref,
        ),
      )}
    >
      {p.refs.map((ref) => (
        <div key={ref} className="min-w-0">
          {sharedLeaf(note, ref, true)}
        </div>
      ))}
    </Row>
  );
}

/** Component renderer for a shared note page (`/s#<token>`): its placeholders, matched by `ref`. */
export const renderSharedComponent = (note: SharedNote) => (block: RenderedBlock) =>
  block.status === "placeholder" ? sharedPlaceholder(note, block.placeholder) : null;
