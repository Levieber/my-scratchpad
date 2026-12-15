import { AlertTriangleIcon } from "lucide-react";

import type { ComponentError, ComponentName } from "@/shared/components";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

function describeError(error: ComponentError): string {
  if (error.kind === "toml")
    return error.unquotedHash ? t.components.unquotedHash : t.components.syntaxError(error.detail);
  if (error.kind === "missingField") return t.components.missingField(error.field, error.item);
  if (error.kind === "missingOneOf")
    return t.components.missingOneOf(error.fields[0], error.fields[1], error.item);
  if (error.kind === "invalidField")
    return t.components.invalidField(error.field, error.expected, error.item);
  if (error.kind === "emptyItems") return t.components.emptyItems;
  if (error.kind === "nestedRow") return t.components.nestedRow(error.item);
  return t.components.unknownItemType(error.item, error.itemType);
}

/** Shown to editors (in Read and Write modes) when a registered component block fails to parse. */
export function ComponentErrorCallout({
  name,
  error,
  line,
  compact = false,
}: {
  name: ComponentName;
  error: ComponentError;
  /** Overrides the displayed line number (e.g. note line number in Write mode). */
  line?: number | undefined;
  compact?: boolean;
}) {
  const shownLine = line ?? (error.kind === "toml" ? error.line : undefined);
  return (
    <section
      data-slot="pad-component-error"
      aria-label={t.components.errorRegion(name)}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-destructive/30 border-l-3 border-l-destructive bg-diff-del px-3.5 py-2.5 text-sm text-destructive",
        !compact && "my-3",
      )}
    >
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">{t.components.parseHeader(name, shownLine)}</strong>{" "}
        <span>{describeError(error)}</span>
      </p>
    </section>
  );
}
