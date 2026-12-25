import {
  DatabaseBackupIcon,
  FilesIcon,
  KeyRoundIcon,
  Link2Icon,
  MonitorSmartphoneIcon,
  ShieldCheckIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { useSessionUser } from "@/modules/access/ui/hooks/session-user.hook";
import type { AccountPage } from "@/shared/domain/pages";
import { t } from "@/shared/ui/helpers/lang";

export type AccountNavEntry = {
  page: AccountPage;
  label: string;
  icon: ReactNode;
};

export type AccountNavGroup = {
  id: "personal" | "admin";
  label: string;
  items: AccountNavEntry[];
};

/**
 * Single source of truth for Account & access navigation links and permission gating, shared by
 * the main workspace rail submenu and the in-page sub-sidebar.
 */
export function useAccountNavGroups(): AccountNavGroup[] {
  const { canReadUsers, canManageInvites } = useSessionUser();
  const personal: AccountNavGroup = {
    id: "personal",
    label: t.accountNav.personal,
    items: [
      { page: "account", label: t.accountNav.account, icon: <UserIcon aria-hidden /> },
      { page: "devices", label: t.accountNav.devices, icon: <MonitorSmartphoneIcon aria-hidden /> },
      { page: "apps", label: t.accountNav.apps, icon: <Link2Icon aria-hidden /> },
      { page: "tokens", label: t.accountNav.tokens, icon: <KeyRoundIcon aria-hidden /> },
      { page: "files", label: t.accountNav.files, icon: <FilesIcon aria-hidden /> },
      { page: "backups", label: t.accountNav.backups, icon: <DatabaseBackupIcon aria-hidden /> },
    ],
  };

  const adminItems: AccountNavEntry[] = [];
  if (canReadUsers) {
    adminItems.push({
      page: "members",
      label: t.accountNav.members,
      icon: <UsersIcon aria-hidden />,
    });
  }
  if (canManageInvites) {
    adminItems.push(
      { page: "invites", label: t.accountNav.invites, icon: <UserPlusIcon aria-hidden /> },
      { page: "roles", label: t.accountNav.roles, icon: <ShieldCheckIcon aria-hidden /> },
    );
  }

  return adminItems.length > 0
    ? [personal, { id: "admin", label: t.accountNav.admin, items: adminItems }]
    : [personal];
}
