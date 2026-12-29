import { CopyIcon, ExternalLinkIcon, PencilIcon, WifiOffIcon } from "lucide-react";
import { useState } from "react";

import { PageNav } from "@/app/ui/components/rail/page-nav";
import type { Share } from "@/app/ui/helpers/api";
import { keys } from "@/app/ui/helpers/queries";
import { useRefresh } from "@/app/ui/hooks/refresh.hook";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { OlderLink } from "@/modules/sharing/ui/components/older-link";
import { broughtIn } from "@/modules/sharing/ui/helpers/share-set";
import {
  copyLink,
  shareNote,
  useShareActions,
  useShareParents,
  useSharesData,
} from "@/modules/sharing/ui/hooks/shares.hook";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { Button, LinkButton } from "@/shared/ui/components/controls/button";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

/** Every note readable by link, to open it, preview what a visitor sees, copy or revoke it. */
export function SharesPage() {
  const loaded = useSharesData();
  const shares = loaded ?? [];
  const parents = useShareParents(shares);
  const online = useOnline();
  const reload = useRefresh(keys.shares);
  const actions = useShareActions();
  const { unshare, busy, revoking: revokingId } = actions;
  const [revoking, setRevoking] = useState<Share | null>(null);
  const [named, setNamed] = useState<Share | null>(null);
  if (revoking && revoking !== named) setNamed(revoking);

  const older = shares.some((s) => s.address === null);
  const titles = new Map(shares.map((s) => [s.note_id, s.title || t.common.untitled]));
  const namedTitle = named ? named.title || t.common.untitled : "";
  const dependents = named ? broughtIn(shares, named.note_id) : 0;

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={t.shell.shared}
          leading={<PageNav />}
          actions={[reload.action]}
          onAction={reload.refresh}
        />
      }
    >
      <PageSection
        id="shares"
        title={shares.length > 0 ? t.share.activeLinksCount(shares.length) : t.share.activeLinks}
        description={t.share.description}
      >
        {!online && (
          <Notice tone="warning" icon={WifiOffIcon}>
            {t.share.offline}
          </Notice>
        )}
        {older && (
          <AlertCard slot="pad-older-links" tone="warning">
            {t.share.olderExplained}
          </AlertCard>
        )}
        {!loaded ? (
          <Loading shape="rows" />
        ) : shares.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center max-wide:p-4">
            <p className="text-sm font-semibold">{t.share.none}</p>
            <ListMessage className="mt-1 p-0">{t.share.noneHint}</ListMessage>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {shares.map((s) => {
              const title = s.title || t.common.untitled;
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
                              void openNote(parent.id);
                            }}
                          >
                            <span className="sr-only">{t.common.under} </span>
                            {parent.title || t.common.untitled}
                          </QuietLinkButton>
                          <span aria-hidden>·</span>
                        </>
                      )}
                      <span>{t.share.sharedAgo(ago(s.created_at))}</span>
                      <span aria-hidden>·</span>
                      <span>{s.via ? t.share.with(titles.get(s.via)) : t.share.publicLink}</span>
                      {s.address !== "private" && (
                        <MetaBadge variant="muted">
                          {s.address === null ? t.share.older : t.share.previews}
                        </MetaBadge>
                      )}
                    </span>
                  </span>
                  <span className="flex max-w-full flex-wrap items-center gap-1.5">
                    <LinkButton
                      variant="outline"
                      size="sm"
                      href={s.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t.share.previewOf(title)}
                    >
                      <ExternalLinkIcon />
                      {t.share.preview}
                    </LinkButton>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t.share.copyLinkOf(title)}
                      onClick={() => void copyLink(s.url)}
                    >
                      <CopyIcon />
                      {t.share.copyLink}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t.share.editOf(title)}
                      onClick={() => shareNote({ id: s.note_id, title: s.title })}
                    >
                      <PencilIcon />
                      {t.share.edit}
                    </Button>
                    {s.address === null && (
                      <OlderLink
                        noteId={s.note_id}
                        title={title}
                        actions={actions}
                        online={online}
                      />
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      destructive
                      aria-label={t.share.revokeOf(title)}
                      disabled={!online || (busy && revokingId !== s.note_id)}
                      pending={revokingId === s.note_id}
                      onClick={() => setRevoking(s)}
                    >
                      {t.share.revoke}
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
        title={t.share.revokeTitle(namedTitle)}
        description={
          <>
            {t.share.revokeDescription}
            {dependents > 0 && ` ${t.share.revokeDependents(dependents)}`}
          </>
        }
        confirmLabel={t.share.revoke}
        destructive
        onConfirm={() => {
          if (revoking) void unshare(revoking.note_id, namedTitle);
        }}
      />
    </Page>
  );
}
