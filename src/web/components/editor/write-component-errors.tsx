import { useMemo } from "react";

import { componentErrorsInBody } from "@/shared/components";
import { ComponentErrorCallout } from "@/web/components/notes/component-error";

/** Live component parse errors shown at the bottom of Write mode while editing. */
export function WriteComponentErrors({ value }: { value: string }) {
  const errors = useMemo(() => componentErrorsInBody(value), [value]);
  if (!errors.length) return null;
  return (
    <div className="flex max-h-36 flex-none flex-col gap-2 overflow-y-auto border-t border-border px-6 py-2.5 max-wide:px-3.5">
      {errors.map((entry, i) => (
        <ComponentErrorCallout
          key={`${entry.name}-${entry.line}-${i}`}
          name={entry.name}
          error={entry.error}
          line={entry.line}
          compact
        />
      ))}
    </div>
  );
}
