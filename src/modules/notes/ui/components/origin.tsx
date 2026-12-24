import { Fragment } from "react";

import { type Origin, originNames } from "@/modules/access/domain/author";
import { t } from "@/shared/ui/helpers/lang";

/**
 * Where a write came from, `via mcp · claude-code · claude-opus-5-5`; nothing when none of it is
 * known. A name goes to the next line whole, its dot staying with the one before it, and is broken
 * only when it is longer than a line.
 */
export function Via({ origin, className }: { origin: Origin; className?: string }) {
  const names = originNames(origin);
  if (names.length === 0) return null;
  return (
    <span className={className}>
      {t.query.via("")}
      {names.map((name, i) => (
        // By place too: a client and its caller may go by one name.
        <Fragment key={`${i} ${name}`}>
          {i > 0 && " "}
          <span className="inline-block max-w-full align-top wrap-anywhere">
            <span translate="no">{name}</span>
            {i < names.length - 1 && "\u00a0·"}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
