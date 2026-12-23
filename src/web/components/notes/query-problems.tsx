import { AUTHORING_LANG } from "@/shared/authoring-errors";
import { queryProblems } from "@/shared/query-problems";
import { ToneIcon } from "@/web/components/shell/notice";
import { useSettled } from "@/web/hooks/settled.hook";

/** Long enough to finish a word: what is half typed (`#due<2026-`) isn't wrong yet. */
const PAUSE_MS = 800;

/** What is wrong with a search, once it isn't being typed; it runs all the same. */
export function QueryProblems({ q }: { q: string }) {
  const settled = useSettled(q, PAUSE_MS);
  const problems = settled === q ? queryProblems(q) : [];
  return (
    // Always there, since a screen reader only follows a region it already knows. Empty, it is out
    // of the flow, so it leaves no gap.
    <output data-slot="pad-query-problems" className="flex flex-col gap-1 text-sm empty:sr-only">
      {problems.map(({ position, message }) => (
        <span key={`${position} ${message}`} className="flex items-start gap-1.5">
          <ToneIcon tone="warning" />
          <span lang={AUTHORING_LANG} className="min-w-0 wrap-anywhere">
            {message}
          </span>
        </span>
      ))}
    </output>
  );
}
