import { SparklesIcon } from "lucide-react";

import { hrefOf, opensElsewhere } from "@/app/ui/helpers/routes";
import { openDoc } from "@/app/ui/hooks/route.hook";
import type { Onboarding, OnboardingStep, StarterName } from "@/modules/docs/domain/onboarding";
import { useDismissOnboarding, useOnboarding } from "@/modules/docs/ui/hooks/onboarding.hook";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { docsPath } from "@/shared/domain/pages";
import { Badge } from "@/shared/ui/components/content/badge";
import { QuietLink } from "@/shared/ui/components/content/quiet";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/** The starter note each step can be tried in; the others need none. */
const TRIED_IN: Partial<Record<OnboardingStep, StarterName>> = {
  tick: "welcome",
  tag: "tags",
  link: "links",
};

const GUIDE = "getting-started";

/**
 * The checklist of a new account, on Home until it is finished or closed. Its boxes tick
 * themselves as the person uses the app, so they are marks rather than controls.
 */
export function GetStarted() {
  const checklist = useOnboarding();
  const { dismiss, pending } = useDismissOnboarding();
  if (!checklist || checklist.dismissed) return null;
  const { steps, notes } = checklist;
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      data-slot="pad-get-started"
      aria-labelledby="get-started"
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 max-wide:p-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="mr-auto flex flex-none items-center gap-2">
          <SparklesIcon aria-hidden="true" className="size-4 flex-none text-primary" />
          <h2 id="get-started" className="text-sm font-semibold">
            {t.start.title}
          </h2>
          <Badge variant="secondary" className="bg-muted text-muted-foreground tabular-nums">
            {t.start.done(done, steps.length)}
          </Badge>
        </div>
        <div className="flex items-center gap-1 text-caption">
          <QuietLink
            href={docsPath(GUIDE)}
            onClick={(event) => {
              if (opensElsewhere(event)) return;
              event.preventDefault();
              openDoc(GUIDE);
            }}
          >
            {t.start.guide}
          </QuietLink>
          <Button
            variant="ghost"
            size="sm"
            pending={pending}
            className="-mr-2 font-normal text-muted-foreground"
            onClick={() =>
              dismiss(true, {
                // The button goes with the card: the page's title keeps the keyboard's place.
                onSuccess: () => document.querySelector<HTMLElement>("main h1")?.focus(),
              })
            }
          >
            {t.start.dismiss}
          </Button>
        </div>
      </div>
      <progress
        aria-hidden="true"
        value={done}
        max={steps.length}
        className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
      />
      <ul className="grid gap-x-6 gap-y-2 wide:grid-cols-2">
        {steps.map((step) => (
          <Step
            key={step.name}
            step={step}
            note={notes.find((n) => n.name === TRIED_IN[step.name])}
          />
        ))}
      </ul>
    </section>
  );
}

function Step({
  step: { name, done },
  note,
}: {
  step: Onboarding["steps"][number];
  note: Onboarding["notes"][number] | undefined;
}) {
  return (
    <li className="flex items-start gap-2 text-sm leading-6">
      {/* The app's box, only to look at: the text beside it says "Done" to a screen reader. */}
      <span inert className="flex-none">
        <Checkbox className="size-6" value={done} />
      </span>
      <span className={cn("min-w-0 wrap-anywhere", done && "text-muted-foreground line-through")}>
        {done && <span className="sr-only">{t.start.stepDone} </span>}
        {t.start.steps[name]}
        {note && !done && (
          <>
            {" "}
            {t.start.in}{" "}
            <QuietLink
              href={hrefOf({ page: "notes", q: "", layout: null, note: note.id, view: null })}
              className="text-primary hover:text-primary"
              onClick={(event) => {
                if (opensElsewhere(event)) return;
                event.preventDefault();
                void openNote(note.id);
              }}
            >
              {note.title}
            </QuietLink>
          </>
        )}
      </span>
    </li>
  );
}
