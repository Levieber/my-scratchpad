import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";
import { Glob } from "bun";
import { renderToStaticMarkup } from "react-dom/server";

import { ComponentsView } from "@/app/ui/components/dev/components-view";
import { PrototypesView } from "@/app/ui/components/dev/prototypes-view";
import { PROTOTYPES, prototypeBySlug } from "@/app/ui/components/dev/prototypes/registry";
import { StarterPrototype } from "@/app/ui/components/dev/prototypes/starter";
import { Workspace } from "@/shared/ui/components/frame/workspace-rail";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";

const slotsOf = (html: string) =>
  [...html.matchAll(/data-slot="([^"]+)"/g)].map(([, slot = ""]) => slot);

/** Components the workbench doesn't show by themselves, each with where to see it. */
const SHOWN_ELSEWHERE: Record<string, string> = {
  "controls/calendar-jump": "a part of DateField's calendar",
  "controls/calendar-views": "a part of DateField's calendar",
  "controls/multi-select-popover": "what MultiSelect opens",
  "controls/select-popover": "what Select opens",
  "frame/app-version": "a line of Settings, empty in a build with no commit",
  "frame/boot-end": "nothing to see: it takes the app's first logo away",
  "frame/page-actions": "a part of PageHeader",
  "frame/page-body": "a part of Page",
  "messages/error-boundary": "nothing to see: it shows CrashScreen when what is in it breaks",
  "messages/status-screen": "what CrashScreen and NotFoundScreen are made of",
  "messages/uncaught-notice": "mounted by the app itself: a button of the workbench shows it",
};

describe("dev workbench", () => {
  // Whoever builds a screen looks there for the control to use, and makes a second one of what
  // they don't find.
  test("every component is on the workbench, or says where to see it", () => {
    const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
    const dev = [...new Glob("src/app/ui/components/dev/*.tsx").scanSync({ cwd: ROOT })]
      .concat([...new Glob("src/app/ui/components/dev/sections/*.tsx").scanSync({ cwd: ROOT })])
      .map(read)
      .join("\n");
    const folder = "src/shared/ui/components/";
    const files = [...new Glob(`${folder}**/*.tsx`).scanSync({ cwd: ROOT })];
    expect(files.length).toBeGreaterThan(40);
    const missing = files
      .map((file) => file.slice(folder.length, -".tsx".length))
      .filter((name) => !dev.includes(`from "@/shared/ui/components/${name}"`))
      .toSorted();
    // Equal, not contained: one that is shown at last leaves the list.
    expect(missing).toEqual(Object.keys(SHOWN_ELSEWHERE));
  });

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
      "pad-busy",
      "pad-stale-bar",
      "pad-stale-label",
      "pad-demo-warning",
      "pad-action-status",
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
