import { useEffect, useState } from "react";

import { PAGES } from "@/shared/pages";
import type { InvitePreview } from "@/shared/users";
import { api, Offline, TimedOut } from "@/web/lib/api";
import { refusal } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";

export function useInvite(token: string) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .previewInvite(token)
      .then((data) => {
        if (active) {
          setPreview(data);
          setLoading(false);
        }
      })
      .catch((e: unknown) => {
        if (!active) return;
        setLoadError(
          e instanceof Offline || e instanceof TimedOut
            ? t.shell.signInOffline
            : t.users.inviteNotFound,
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const accept = async (input: { username: string; password: string; name?: string }) => {
    setPending(true);
    setSubmitError(null);
    try {
      await api.acceptInvite(token, input);
      location.replace(PAGES.home);
    } catch (e) {
      setPending(false);
      if (e instanceof Offline) setSubmitError(t.shell.signInOffline);
      else if (e instanceof TimedOut) setSubmitError(t.shell.timedOut);
      else setSubmitError(refusal(e) ?? t.shell.notDone);
    }
  };

  const unavailableMessage =
    loadError ??
    (preview?.status === "used"
      ? t.users.inviteUsed
      : preview?.status === "expired"
        ? t.users.inviteExpired
        : null);

  return { preview, loading, unavailableMessage, submitError, pending, accept };
}
