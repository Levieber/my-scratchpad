import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import { useOpenResets, useRevokeReset } from "@/modules/access/ui/hooks/users.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

/** The password reset links that can still be used; nothing when there are none. */
export function ResetsSection({ onRevoked }: { onRevoked: (userId: string) => void }) {
  const { canResetPasswords } = useSessionUser();
  const online = useOnline();
  const resets = useOpenResets(canResetPasswords).data ?? [];
  const { revoke, busy, error } = useRevokeReset();

  if (resets.length === 0 && !error) return null;
  return (
    <section aria-labelledby="open-resets-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionLabel id="open-resets-heading">{t.users.openResets}</SectionLabel>
        <p className="text-caption text-muted-foreground">{t.users.openResetsDescription}</p>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="flex flex-col gap-2">
        {resets.map((reset) => (
          <li
            key={reset.user_id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
          >
            <span className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold">{reset.name}</span>
              <span className="text-xs text-muted-foreground">
                {`@${reset.username} · ${t.users.resetMadeBy(reset.created_by_name)} · ${t.users.resetExpires(dateTime(reset.expires_at))}`}
              </span>
            </span>
            <Button
              variant="outline"
              disabled={!online || busy}
              aria-label={t.users.revokeResetNamed(reset.name)}
              onClick={() =>
                void revoke(reset.user_id, reset.name).then((done) => {
                  if (done) onRevoked(reset.user_id);
                })
              }
            >
              {t.users.revoke}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
