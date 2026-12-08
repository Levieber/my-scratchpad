import { Field } from "@base-ui/react/field";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { Hint } from "@/web/components/shell/hint";
import { Button } from "@/web/components/ui/button";
import { Checkbox } from "@/web/components/ui/checkbox";
import { type RenamePrompt, useRenameLinksPrompt } from "@/web/hooks/rename-links.hook";

/**
 * Inline prompt shown after a save renames a note that other live notes link to by its old title:
 * ticked by default, dismissable, and accepting calls `POST /api/notes/{id}/links/rename`.
 */
export function RenameLinksBanner() {
  const { prompt, online, busy, accept, dismiss } = useRenameLinksPrompt();
  if (!prompt) return null;
  return (
    <PromptBody
      key={`${prompt.noteId}:${prompt.from}`}
      prompt={prompt}
      online={online}
      busy={busy}
      onAccept={accept}
      onDismiss={dismiss}
    />
  );
}

function PromptBody({
  prompt,
  online,
  busy,
  onAccept,
  onDismiss,
}: {
  prompt: RenamePrompt;
  online: boolean;
  busy: boolean;
  onAccept: () => Promise<void>;
  onDismiss: () => void;
}) {
  const [update, setUpdate] = useState(true);
  const subjects = prompt.count === 1 ? "1 note links" : `${prompt.count} notes link`;

  return (
    <section
      aria-label="Update links"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-caption"
    >
      <Field.Root className="min-w-0 flex-1">
        <Field.Label className="flex items-center gap-2">
          <Checkbox
            className="size-6 flex-none"
            checked={update}
            onCheckedChange={setUpdate}
            disabled={busy}
          />
          <span className="wrap-anywhere">
            {subjects} to &quot;{prompt.from}&quot;. Update links
          </span>
        </Field.Label>
      </Field.Root>
      <div className="flex items-center gap-1.5">
        <Button size="sm" disabled={!online || busy || !update} onClick={() => void onAccept()}>
          {busy ? "Updating…" : "Update"}
        </Button>
        <Hint label="Dismiss">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Dismiss"
            disabled={busy}
            onClick={onDismiss}
          >
            <XIcon />
          </Button>
        </Hint>
      </div>
    </section>
  );
}
