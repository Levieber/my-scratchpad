import { describe, expect, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

import { ComponentsView } from "@/app/ui/components/dev/components-view";
import { PrototypesView } from "@/app/ui/components/dev/prototypes-view";
import { PROTOTYPES, prototypeBySlug } from "@/app/ui/components/dev/prototypes/registry";
import { StarterPrototype } from "@/app/ui/components/dev/prototypes/starter";
import { Workspace } from "@/shared/ui/components/frame/workspace-rail";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";

const slotsOf = (html: string) =>
  [...html.matchAll(/data-slot="([^"]+)"/g)].map(([, slot = ""]) => slot);

describe("dev workbench", () => {
  test("components view renders every design-layer primitive family and state with pad- slots", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <Workspace>
          <ComponentsView onNavigate={() => {}} />
        </Workspace>
      </TooltipProvider>,
    );

    const slots = slotsOf(html);
    expect(slots.filter((s) => !s.startsWith("pad-"))).toEqual([]);
    for (const slot of [
      "pad-page",
      "pad-page-header",
      "pad-page-toolbar",
      "pad-page-section",
      "pad-button",
      "pad-spinner",
      "pad-notice",
      "pad-demo-alert",
      "pad-disclosure-button",
      "pad-show-all",
      "pad-quiet-link",
      "pad-quiet-button",
      "pad-toggle",
      "pad-segmented",
      "pad-segment",
      "pad-segment-mark",
      "pad-choice-group",
      "pad-choice-item",
      "pad-checkbox",
      "pad-switch",
      "pad-tabs",
      "pad-theme-switcher",
      "pad-chip-toggle",
      "pad-chip-button",
      "pad-chip-select",
      "pad-chip-remove",
      "pad-badge",
      "pad-meta-badge",
      "pad-field",
      "pad-field-description",
      "pad-input",
      "pad-textarea",
      "pad-input-group",
      "pad-select-trigger",
      "pad-multi-select-trigger",
      "pad-date-field",
      "pad-combobox-input",
      "pad-menu-trigger",
      "pad-row",
      "pad-card",
      "pad-cover-button",
      "pad-section-label",
      "pad-list-message",
      "pad-rail-group",
      "pad-rail-item",
      "pad-rail-branch",
      "pad-rail-more",
      "pad-rail-button",
    ])
      expect([slot, html.includes(`data-slot="${slot}"`)]).toEqual([slot, true]);

    // States represented: pressed/checked, disabled, invalid, current, destructive, empty/error.
    expect(html).toContain("data-pressed");
    expect(html).toContain("data-checked");
    expect(html).toContain("data-disabled");
    expect(html).toContain("data-current");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Delete");
    expect(html).toContain("No matches.");
    expect(html).toContain("Show caret list");
    expect(html).toContain("Show empty state");
  });

  test("prototypes registry includes a starter prototype and renders its index and screen", () => {
    const starter = prototypeBySlug("starter");
    expect(starter).toBeDefined();
    expect(PROTOTYPES.length).toBeGreaterThanOrEqual(1);

    const indexHtml = renderToStaticMarkup(
      <TooltipProvider>
        <Workspace>
          <PrototypesView slug={null} onNavigate={() => {}} />
        </Workspace>
      </TooltipProvider>,
    );
    expect(slotsOf(indexHtml).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(indexHtml).toContain("/_dev/prototypes/starter");
    expect(indexHtml).toContain(starter!.title);

    const screenHtml = renderToStaticMarkup(
      <TooltipProvider>
        <Workspace>
          <StarterPrototype />
        </Workspace>
      </TooltipProvider>,
    );
    expect(slotsOf(screenHtml).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(screenHtml).toContain('data-slot="pad-page"');

    const bareHtml = renderToStaticMarkup(
      <TooltipProvider>
        <StarterPrototype bare />
      </TooltipProvider>,
    );
    expect(slotsOf(bareHtml).filter((s) => !s.startsWith("pad-"))).toEqual([]);
    expect(bareHtml).not.toContain("Hide sidebar");
  });
});
