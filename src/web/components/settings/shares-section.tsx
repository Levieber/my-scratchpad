import { CopyIcon } from "lucide-react";

import { SettingsSection } from "@/web/components/settings/settings-section";
import { Button } from "@/web/components/shell/button";
import { IconButton } from "@/web/components/shell/icon-button";
import { ListMessage } from "@/web/components/shell/list-message";
import { QuietLinkButton } from "@/web/components/shell/quiet";
import { openNote } from "@/web/hooks/editor.hook";
import { useOnline } from "@/web/hooks/online.hook";
import { go } from "@/web/hooks/route.hook";
import { copyLink, useShareActions, useShares } from "@/web/hooks/shares.hook";

/** Every note readable by link, to find a link again or revoke it. */
export function SharesSection() {
  const shares = useShares();
  const online = useOnline();
  const { unshare, busy } = useShareActions();
  const titles = new Map(shares.map((s) => [s.note_id, s.title]));
  return (
    <SettingsSection
      id="shares"
      title="Shared notes"
      description="Notes anyone with their link can read, without your token. Stopping a note's sharing ends its link, and the links of the notes shared with it."
      unavailable={!online && "Sharing needs the server."}
    >
      {shares.length === 0 ? (
        <ListMessage className="p-0">No note is shared. Share one from its menu.</ListMessage>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {shares.map((s) => (
            <li key={s.note_id} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <QuietLinkButton
                  className="text-left text-foreground"
                  onClick={() => {
                    go("notes");
                    void openNote(s.note_id);
                  }}
                >
                  {s.title || "Untitled"}
                </QuietLinkButton>
                {s.via && (
                  <span className="truncate text-xs text-muted-foreground">
                    with {titles.get(s.via) ?? "another note"}
                  </span>
                )}
              </span>
              <IconButton
                label={`Copy the link to "${s.title}"`}
                hint="Copy link"
                onClick={() => void copyLink(s.url)}
              >
                <CopyIcon />
              </IconButton>
              <Button
                variant="ghost"
                size="sm"
                destructive
                aria-label={`Stop sharing "${s.title}"`}
                disabled={!online || busy}
                onClick={() => unshare(s.note_id)}
              >
                Stop sharing
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
