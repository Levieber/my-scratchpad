import { useEffect } from "react";
import { toast } from "sonner";

import { useServerVersion } from "@/app/ui/hooks/version.hook";
import { BUILD, runsAnother, shortCommit } from "@/shared/domain/build";
import { t } from "@/shared/ui/helpers/lang";

const ID = "version";

/**
 * A toast, on whichever page is open, when the server runs another build than this app (a page left
 * open over a deploy, or a rollback), offering to reload into it. It stays until then or until it is
 * closed (it covers the footer); it comes back only when the server's build changes again, and a
 * server back on this build takes it away.
 */
export function VersionNotice() {
  const server = useServerVersion();
  useEffect(() => {
    // Still asking: nothing is shown yet to take away. A dismiss now would also land after the
    // toast that follows, since Sonner defers it to the next frame, and on a busy page take it away.
    if (server === undefined) return;
    if (!server || !runsAnother(shortCommit(BUILD.commit), server)) {
      toast.dismiss(ID);
      return;
    }
    toast(t.shell.otherVersion(server), {
      id: ID,
      duration: Infinity,
      closeButton: true,
      action: { label: t.common.reload, onClick: () => location.reload() },
    });
  }, [server]);
  return null;
}
