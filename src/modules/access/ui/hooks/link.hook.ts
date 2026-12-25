import { useEffect, useState } from "react";

import { api, Offline, TimedOut } from "@/app/ui/helpers/api";
import { refusal } from "@/app/ui/helpers/failures";
import { PAGES } from "@/shared/domain/pages";
import { t } from "@/shared/ui/helpers/lang";

/**
 * What `useInvite` and `useReset` share: what a single-use link is, why it can't be used, and
 * using it, which signs this browser in and opens the app.
 */
function useLink<P extends { status: "valid" | "used" | "expired" }>(
  token: string,
  read: (token: string) => Promise<P>,
  said: { missing: string; used: string; expired: string },
) {
  const [preview, setPreview] = useState<P | null>(null);
  const [failed, setFailed] = useState<"offline" | "missing" | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    void read(token)
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((e: unknown) => {
        if (active)
          setFailed(e instanceof Offline || e instanceof TimedOut ? "offline" : "missing");
      });
    return () => {
      active = false;
    };
  }, [token, read]);

  const submit = async (send: () => Promise<unknown>) => {
    if (pending) return;
    setPending(true);
    setSubmitError(null);
    try {
      await send();
      location.replace(PAGES.home);
    } catch (e) {
      setPending(false);
      setSubmitError(refusal(e));
    }
  };

  const unavailable =
    failed === "offline"
      ? t.shell.signInOffline
      : failed === "missing"
        ? said.missing
        : preview && preview.status !== "valid"
          ? said[preview.status]
          : null;

  return {
    preview: preview?.status === "valid" ? preview : null,
    loading: preview === null && failed === null,
    unavailable,
    submitError,
    pending,
    submit,
  };
}

export function useInvite(token: string) {
  const { submit, ...link } = useLink(token, api.previewInvite, {
    missing: t.users.inviteNotFound,
    used: t.users.inviteUsed,
    expired: t.users.inviteExpired,
  });
  const accept = (input: { username: string; password: string; name?: string }) =>
    submit(() => api.acceptInvite(token, input));
  return { ...link, accept };
}

export function useReset(token: string) {
  const { submit, ...link } = useLink(token, api.previewReset, {
    missing: t.users.resetNotFound,
    used: t.users.resetUsed,
    expired: t.users.resetExpired,
  });
  return { ...link, accept: (password: string) => submit(() => api.acceptReset(token, password)) };
}
