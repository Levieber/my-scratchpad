import { useQuery } from "@tanstack/react-query";
import { flushSync } from "react-dom";

import { api, type Template } from "@/app/ui/helpers/api";
import { keys, POLL_MS } from "@/app/ui/helpers/queries";
import { timeZone } from "@/app/ui/helpers/time-zone";
import { bodyRef } from "@/app/ui/hooks/focus";
import { navigateCloseNote, currentRoute } from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";
import { renderTemplate, localNow } from "@/modules/notes/domain/templates";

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
    const made = renderTemplate(template, localNow(timeZone()));
    void session.createSaved(made.body, made.tags.join(", "), made.title);
  });
  bodyRef.current?.focus();
}
