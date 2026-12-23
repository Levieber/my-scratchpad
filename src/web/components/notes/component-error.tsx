import { AlertTriangleIcon } from "lucide-react";

import { AUTHORING_LANG, unreadBlock } from "@/shared/authoring-errors";
import type { ComponentError, ComponentName } from "@/shared/components";
import { t } from "@/web/lib/lang";

/** Shown to editors in the Read view in place of a component block that can't be read. */
export function ComponentErrorCallout({
  name,
  errors,
}: {
  name: ComponentName;
  errors: readonly ComponentError[];
}) {
  const { heading, reasons } = unreadBlock(name, errors);
  return (
    <section
      data-slot="pad-component-error"
      aria-label={t.components.errorRegion(name)}
      className="my-3 flex items-start gap-2.5 rounded-lg border border-destructive/30 border-l-3 border-l-destructive bg-diff-del px-3.5 py-2.5 text-sm text-destructive"
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div lang={AUTHORING_LANG} className="min-w-0 flex-1">
        <strong className="font-semibold">{heading}</strong>{" "}
        {reasons.length === 1 ? (
          <span>{reasons[0]}</span>
        ) : (
          <ul className="list-disc pl-4">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
