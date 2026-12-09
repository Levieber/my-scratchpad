import { CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useState } from "react";

import { Button, LinkButton } from "@/web/components/shell/button";
import { ConfirmDialog } from "@/web/components/shell/confirm-dialog";
import { ListMessage } from "@/web/components/shell/list-message";
import { Page, PageHeader, PageSection } from "@/web/components/shell/page";
import { QuietLinkButton } from "@/web/components/shell/quiet";
import { PageNav } from "@/web/components/workspace/page-nav";
import { openNote } from "@/web/hooks/editor.hook";
import { useOnline } from "@/web/hooks/online.hook";
import { go } from "@/web/hooks/route.hook";
import { copyLink, useShareActions, useShareParents, useSharesData } from "@/web/hooks/shares.hook";
import type { Share } from "@/web/lib/api";
import { ago, plural } from "@/web/lib/listing";

/** Every note readable by link, to open it, preview what a visitor sees, copy or revoke it. */
export function SharesPage() {
  const loaded = useSharesData();
  const shares = loaded ?? [];
  const parents = useShareParents(shares);
  const online = useOnline();
  const { unshare, busy } = useShareActions();
  const [revoking, setRevoking] = useState<Share | null>(null);
  const [named, setNamed] = useState<Share | null>(null);
  if (revoking && revoking !== named) setNamed(revoking);

  const titles = new Map(shares.map((s) => [s.note_id, s.title || "Untitled"]));
  const namedTitle = named ? named.title || "Untitled" : "";
  const dependents = named ? shares.filter((s) => s.via === named.note_id).length : 0;

  return (
    <Page width="wide" header={<PageHeader title="Shared" leading={<PageNav />} />}>
      <PageSection
        id="shares"
        title={shares.length > 0 ? `Active links · ${shares.length}` : "Active links"}
        description="Notes anyone with their link can read, without your token. Revoking a note's link ends it immediately, and the links of notes shared with it."
      >
        {!online && <output className="text-sm text-destructive">Sharing needs the server.</output>}
        {!loaded ? (
          <ListMessage className="p-0">Loading…</ListMessage>
        ) : shares.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center max-wide:p-4">
            <p className="text-sm font-semibold">No shared notes</p>
            <ListMessage className="mt-1 p-0">
              Open any note and click Share to create a read-only public link.
            </ListMessage>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {shares.map((s) => {
              const title = s.title || "Untitled";
              const parent = parents.get(s.note_id);
              return (
                <li
                  key={s.note_id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
                >
                  <span className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                    <QuietLinkButton
                      className="self-start text-left text-sm font-semibold text-foreground"
                      onClick={() => {
                        go("notes");
                        void openNote(s.note_id);
                      }}
                    >
                      {title}
                    </QuietLinkButton>
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                      {parent && (
                        <>
                          <QuietLinkButton
                            className="-my-1 max-w-44 text-left"
                            onClick={() => {
                              go("notes");
                              void openNote(parent.id);
                            }}
                          >
                            <span className="sr-only">Under </span>
                            {parent.title || "Untitled"}
                          </QuietLinkButton>
                          <span aria-hidden>·</span>
                        </>
                      )}
                      <span>Shared {ago(s.created_at)}</span>
                      <span aria-hidden>·</span>
                      <span>
                        {s.via
                          ? `with ${titles.get(s.via) ?? "another note"}`
                          : "Public read-only link"}
                      </span>
                    </span>
                  </span>
                  <span className="flex max-w-full flex-wrap items-center gap-1.5">
                    <LinkButton
                      variant="outline"
                      size="sm"
                      href={s.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Preview "${title}"`}
                    >
                      <ExternalLinkIcon />
                      Preview
                    </LinkButton>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Copy link for "${title}"`}
                      onClick={() => void copyLink(s.url)}
                    >
                      <CopyIcon />
                      Copy link
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      destructive
                      aria-label={`Revoke "${title}"`}
                      disabled={!online || busy}
                      onClick={() => setRevoking(s)}
                    >
                      Revoke
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </PageSection>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={`Revoke link for "${namedTitle}"?`}
        description={
          <>
            Anyone with this link will no longer be able to read it.
            {dependents > 0 &&
              ` ${plural(dependents, "other note", "other notes")} shared with it will stop being shared too.`}
          </>
        }
        confirmLabel="Revoke"
        destructive
        onConfirm={() => {
          if (revoking) unshare(revoking.note_id);
        }}
      />
    </Page>
  );
}
