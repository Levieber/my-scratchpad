// Renders registered note components in both the PWA Read view and shared pages. Exhaustively
// keyed by `ComponentName` from the shared registry (`src/shared/components.ts`), so adding a
// component to the registry requires adding its renderer here.
import type { ReactNode } from "react";

import type { ComponentBlock, ComponentName, ParsedComponent } from "@/shared/components";
import { ComponentErrorCallout } from "@/web/components/notes/component-error";
import { EmbeddedView } from "@/web/components/notes/embedded-view";
import { FormCard } from "@/web/components/notes/form-card";
import { SharedStatCard, StatCard } from "@/web/components/notes/stat-card";
import { SharedTotalCard, TotalCard } from "@/web/components/notes/total-card";
import { SharedEmbed } from "@/web/components/share/shared-embed";
import type { SharedNote } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

type ComponentContext =
  | { mode: "live"; canEdit: boolean; noteId: string }
  | { mode: "shared"; note: SharedNote };

type RendererMap = {
  [K in ComponentName]: (
    component: Extract<ParsedComponent, { type: K }>,
    context: ComponentContext,
    nested: boolean,
  ) => ReactNode;
};

const RENDERERS: RendererMap = {
  "pad-view": (component, context, nested) =>
    context.mode === "live" ? (
      <EmbeddedView embed={component.data} nested={nested} />
    ) : (
      <SharedEmbed embed={component.data} found={context.note.embeds} nested={nested} />
    ),
  "pad-stat": (component, context, nested) =>
    context.mode === "live" ? (
      <StatCard stat={component.data} nested={nested} />
    ) : (
      <SharedStatCard stat={component.data} found={context.note.stats} nested={nested} />
    ),
  "pad-total": (component, context, nested) =>
    context.mode === "live" ? (
      <TotalCard total={component.data} nested={nested} />
    ) : (
      <SharedTotalCard total={component.data} found={context.note.totals} nested={nested} />
    ),
  // Entries are written by people who can write, so a visitor or a read-only note shows the code.
  "pad-form": (component, context, nested) =>
    context.mode === "live" && context.canEdit && context.noteId ? (
      <FormCard form={component.data} host={context.noteId} nested={nested} />
    ) : null,
  "pad-row": (component, context) => {
    const hasView = component.data.items.some((item) => item.type === "pad-view");
    return (
      <section
        data-slot="pad-row"
        aria-label={t.components.rowRegion}
        className={cn(
          "my-3 grid grid-cols-1 gap-3",
          hasView
            ? "wide:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]"
            : "wide:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]",
        )}
      >
        {component.data.items.map((item, i) => (
          <div key={i} className="min-w-0">
            {renderParsed(item, context, true)}
          </div>
        ))}
      </section>
    );
  },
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

function renderBlock(block: ComponentBlock, context: ComponentContext): ReactNode {
  if (block.status === "ok") return renderParsed(block.component, context, false);
  // Only editors see why a block failed to parse; visitors see the plain code block fallback.
  if (context.mode === "live" && context.canEdit)
    return <ComponentErrorCallout name={block.name} error={block.error} />;
  return null;
}

/** Component renderer for the PWA Read view. */
export const renderLiveComponent = (canEdit: boolean, noteId: string) => {
  const context: ComponentContext = { mode: "live", canEdit, noteId };
  return (block: ComponentBlock) => renderBlock(block, context);
};

/** Component renderer for a shared note page (`/s/:token`). */
export const renderSharedComponent = (note: SharedNote) => {
  const context: ComponentContext = { mode: "shared", note };
  return (block: ComponentBlock) => renderBlock(block, context);
};
