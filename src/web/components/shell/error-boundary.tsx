import { Component, type ReactNode } from "react";

import { CrashScreen } from "@/web/components/shell/crash-screen";
import { logError } from "@/web/lib/error-log";
import { keepTyped } from "@/web/lib/session";

/**
 * Catches what rendering throws, anywhere under it, so the app never goes blank. What was typed
 * and not yet sent is put in the outbox first, which survives the reload.
 *
 * There is no Retry: a script that failed to download is remembered as failed by the module that
 * asked for it (`React.lazy`), so drawing again would throw the same error. A reload asks again.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  override componentDidCatch(error: unknown) {
    logError(error, "render", true);
    try {
      keepTyped();
    } catch (e) {
      logError(e, "keepTyped", false);
    }
  }

  override render() {
    return this.state.crashed ? (
      <CrashScreen onReload={() => location.reload()} />
    ) : (
      this.props.children
    );
  }
}
