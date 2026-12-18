import { XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { IconButton } from "@/web/components/shell/icon-button";
import { type RenamePrompt, useRenameLinksPrompt } from "@/web/hooks/rename-links.hook";
import { t } from "@/web/lib/lang";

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

  return (
    <section
      aria-label={t.editor.updateLinks}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border border-l-3 border-l-primary bg-card px-3 py-2 text-caption"
    >
      <Checkbox
        fieldClassName="min-w-0 flex-1"
        labelClassName="text-caption"
        className="size-6 flex-none"
        value={update}
        onValueChange={setUpdate}
        disabled={busy}
        label={
          <span className="wrap-anywhere">
            {t.editor.updateLinksPrompt(prompt.count, prompt.from)}
          </span>
        }
      />
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          disabled={!online || !update}
          pending={busy}
          onClick={() => void onAccept()}
        >
          {busy ? t.editor.updating : t.common.update}
        </Button>
        <IconButton label={t.common.dismiss} size="icon-sm" disabled={busy} onClick={onDismiss}>
          <XIcon />
        </IconButton>
      </div>
    </section>
  );
}
