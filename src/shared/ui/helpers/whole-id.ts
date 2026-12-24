import { createElement, Fragment, type ReactNode } from "react";

import { t } from "@/shared/ui/helpers/lang";

/**
 * `words` as they are shown, the request's id in them kept on one line: it has hyphens, where a
 * line would break. Styled rather than joined by no-break characters, which would be copied with it.
 */
export const wholeId = (words: string): ReactNode => {
  const [open = "", close = ""] = t.shell.requestId("\n").split("\n");
  const at = words.lastIndexOf(open);
  if (at < 0) return words;
  const start = at + open.length;
  const end = words.indexOf(close, start) + close.length;
  const id = createElement(
    "span",
    { className: "inline-block max-w-full wrap-anywhere" },
    words.slice(start, end),
  );
  return createElement(Fragment, null, words.slice(0, start), id, words.slice(end));
};
