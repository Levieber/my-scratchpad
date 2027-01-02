// Sketches on a page of their own, for whoever decides on them without this checkout: the entry of
// `bun run prototype:page` (scripts/prototype-page.ts), which names them in `data-sketches`. The page
// is read in a frame with no address to change, no storage and no network, so what the workbench
// takes from the address is chosen here with buttons.
import { useState } from "react";
import { createRoot } from "react-dom/client";

import { prototypeBySlug, type PrototypeEntry } from "@/app/ui/components/dev/prototypes/registry";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import { Toaster } from "@/shared/ui/components/messages/toaster";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";
import { startTheme, theme } from "@/shared/ui/helpers/theme";
import { useStore } from "@/shared/ui/hooks/store.hook";

function PrototypePage({ entries }: { entries: readonly [PrototypeEntry, ...PrototypeEntry[]] }) {
  const chosenTheme = useStore(theme);
  const [slug, setSlug] = useState(entries[0].slug);
  const [chosenState, setChosenState] = useState<string>();
  const entry = entries.find((e) => e.slug === slug) ?? entries[0];
  const states = entry.states ?? [];
  // Kept from one sketch to the next, so the same state of two directions is compared.
  const state = states.find((s) => s === chosenState) ?? states[0];
  const Sketch = entry.Component;
  const standalone = entries.length === 1 && states.length === 0 && entry.frame === "fullscreen";

  return (
    <TooltipProvider delay={400}>
      <div className="flex h-dvh flex-col">
        {!standalone && (
          <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-card px-3 py-2">
            {entries.length > 1 && (
              <Segmented aria-label="Sketch" value={slug} onValueChange={setSlug}>
                {entries.map((e) => (
                  <SegmentedItem key={e.slug} value={e.slug}>
                    {e.title}
                  </SegmentedItem>
                ))}
              </Segmented>
            )}
            {state !== undefined && states.length > 1 && (
              <Segmented aria-label="State" value={state} onValueChange={setChosenState}>
                {states.map((s) => (
                  <SegmentedItem key={s} value={s}>
                    {s}
                  </SegmentedItem>
                ))}
              </Segmented>
            )}
            <ThemeSwitcher />
            <p className="text-caption text-muted-foreground">
              A sketch with sample data, not the final design.
            </p>
          </div>
        )}
        <div className="min-h-0 flex-1">
          <Sketch key={`${entry.slug} ${state}`} bare={!standalone} state={state} />
        </div>
      </div>
      <Toaster theme={chosenTheme} position="bottom-center" />
    </TooltipProvider>
  );
}

startTheme();
const root = document.getElementById("root")!;
const [first, ...rest] = (root.dataset["sketches"] ?? "")
  .split(" ")
  .flatMap((slug) => prototypeBySlug(slug) ?? []);
if (first) createRoot(root).render(<PrototypePage entries={[first, ...rest]} />);
