import { useQuery } from "@tanstack/react-query";
import { flushSync } from "react-dom";

import { renderTemplate, localNow } from "@/modules/notes/domain/templates";
import { bodyRef } from "@/web/hooks/focus";
import { navigateCloseNote, currentRoute } from "@/web/hooks/route.hook";
import { api, type Template } from "@/web/lib/api";
import { keys, POLL_MS } from "@/web/lib/queries";
import { session } from "@/web/lib/session";

/** The `kind:template` notes from `GET /api/templates`; undefined until the first response arrives. */
export const useTemplates = () =>
  useQuery({ queryKey: keys.templates, queryFn: api.templates, refetchInterval: POLL_MS }).data;

/**
 * A new note made from `template`, its placeholders filled on this device's clock (so it works
 * offline), opened in the editor with the cursor in its body.
 */
export function startFromTemplate(template: Template) {
  const route = currentRoute();
  if (route.page !== "notes" || route.note !== null) navigateCloseNote();
  flushSync(() => {
    const made = renderTemplate(template, localNow());
    void session.createSaved(made.body, made.tags.join(", "), made.title);
  });
  bodyRef.current?.focus();
}
