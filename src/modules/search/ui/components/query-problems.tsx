import { AuthoringReasons } from "@/modules/blocks/ui/components/component-error";
import { queryProblems } from "@/modules/search/domain/query-problems";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { useSettled } from "@/shared/ui/hooks/settled.hook";

/** Long enough to finish a word: what is half typed (`#due<2026-`) isn't wrong yet. */
const PAUSE_MS = 800;

/** What is wrong with a search, once it isn't being typed; it runs all the same. */
export function QueryProblems({ q }: { q: string }) {
  const settled = useSettled(q, PAUSE_MS);
  const problems = settled === q ? queryProblems(q) : [];
  return (
    // Always there, since a screen reader only follows a region it already knows. Empty, it is out
    // of the flow, so it leaves no gap.
    <output data-slot="pad-query-problems" className="block empty:sr-only">
      {problems.length > 0 && (
        <AlertCard slot="pad-query-problem" tone="warning">
          <AuthoringReasons reasons={problems.map(({ message }) => message)} />
        </AlertCard>
      )}
    </output>
  );
}
