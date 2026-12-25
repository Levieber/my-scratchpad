import { useState } from "react";

import type { InviteSummary } from "@/modules/access/domain/schemas";
import { outranks } from "@/modules/access/domain/scopes";
import type { SessionUser } from "@/modules/access/domain/users";
import { CreatedLink } from "@/modules/access/ui/components/created-link";
import { useInvites } from "@/modules/access/ui/hooks/users.hook";
import { dateTime } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { Badge } from "@/shared/ui/components/content/badge";
import { SectionLabel } from "@/shared/ui/components/content/section-label";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import { t } from "@/shared/ui/helpers/lang";

const statusLabel = (status: InviteSummary["status"]) =>
  status === "valid"
    ? t.users.statusValid
    : status === "used"
      ? t.users.statusUsed
      : t.users.statusExpired;

/** Single-use invite creation, one-time link display, and revocation on `/users`. */
export function InvitesSection({ me }: { me: SessionUser | null }) {
  const online = useOnline();
  const {
    roles,
    invites,
    loading,
    created,
    creating,
    error,
    revokedNotice,
    createInvite,
    revokeInvite,
  } = useInvites();
  const [selectedRole, setSelectedRole] = useState("");
  const [revoking, setRevoking] = useState<InviteSummary | null>(null);

  const invitableRoles = roles.filter(
    (role) => me !== null && outranks(me.role_position, role.position),
  );
  const chosenRole = invitableRoles.some((r) => r.id === selectedRole)
    ? selectedRole
    : (invitableRoles[0]?.id ?? "");

  return (
    <section aria-labelledby="users-invites-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionLabel id="users-invites-heading">{t.users.invites}</SectionLabel>
        <p className="text-caption text-muted-foreground">{t.users.invitesDescription}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
        {invitableRoles.length > 0 ? (
          <>
            <Select
              label={t.users.role}
              value={chosenRole}
              onValueChange={setSelectedRole}
              options={invitableRoles.map((r) => ({ value: r.id, label: r.name }))}
              disabled={!online || creating}
            />
            <Button
              pending={creating}
              disabled={!online || !chosenRole}
              onClick={() => void createInvite(chosenRole)}
            >
              {t.users.createInvite}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t.users.noRolesToInvite}</p>
        )}
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {revokedNotice && <Notice tone="success">{t.users.revoked}</Notice>}

      {created && (
        <CreatedLink
          key={created.id}
          title={t.users.inviteCreatedTitle}
          hint={t.users.inviteCreatedHint}
          url={created.url}
          copiedNotice={t.users.copied}
        />
      )}

      {loading ? (
        <Loading shape="rows" />
      ) : invites.length === 0 ? (
        <ListMessage>{t.users.noInvites}</ListMessage>
      ) : (
        <ul className="flex flex-col gap-2">
          {invites.map((invite) => (
            <li
              key={invite.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span>{invite.role_name}</span>
                  <Badge variant={invite.status === "valid" ? "secondary" : "outline"}>
                    {statusLabel(invite.status)}
                  </Badge>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t.users.invitedBy(invite.created_by_name)} ·{" "}
                  {t.users.expires(dateTime(invite.expires_at))}
                </span>
              </span>
              {invite.status === "valid" &&
                me !== null &&
                outranks(me.role_position, invite.role_position) && (
                  <Button variant="outline" disabled={!online} onClick={() => setRevoking(invite)}>
                    {t.users.revoke}
                  </Button>
                )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={t.users.revokeTitle}
        description={t.users.revokeDescription(revoking?.role_name ?? "")}
        confirmLabel={t.users.revoke}
        destructive
        onConfirm={() => {
          if (revoking) void revokeInvite(revoking);
        }}
      />
    </section>
  );
}
