import { AlertTriangleIcon } from "lucide-react";

import { AUTHORING_LANG, blockError } from "@/shared/authoring-errors";
import type { ComponentError, ComponentName } from "@/shared/components";
import { t } from "@/web/lib/lang";

/** Shown to editors in the Read view when a registered component block fails to parse. */
export function ComponentErrorCallout({
  name,
  error,
}: {
  name: ComponentName;
  error: ComponentError;
}) {
  const { heading, reason } = blockError(
    name,
    error,
    error.kind === "toml" ? error.line : undefined,
  );
  return (
    <section
      data-slot="pad-component-error"
      aria-label={t.components.errorRegion(name)}
      className="my-3 flex items-start gap-2.5 rounded-lg border border-destructive/30 border-l-3 border-l-destructive bg-diff-del px-3.5 py-2.5 text-sm text-destructive"
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p lang={AUTHORING_LANG} className="min-w-0 flex-1">
        <strong className="font-semibold">{heading}</strong> <span>{reason}</span>
      </p>
    </section>
  );
}
