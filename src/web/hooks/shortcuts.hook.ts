import { useEffect } from "react";

import { replaceToNotes } from "@/web/hooks/route.hook";
import { openSearch, startNote } from "@/web/hooks/show-notes.hook";
import { keepTyped, session } from "@/web/lib/session";

/** Keyboard shortcuts, the share target (/?text=...), and keeping an edit when the tab closes. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A field that used the key itself (the body: Ctrl+K makes a link there) has the last word.
      if (e.defaultPrevented) return;
      // Ctrl+K types nothing, so unlike "/" it works from inside a field too. Taken from the
      // browser, whose own Ctrl+K searches the web.
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        openSearch();
      } else if (e.key.toLowerCase() === "n" && e.ctrlKey && e.altKey) {
        e.preventDefault();
        startNote();
      } else if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void session.save();
      }
    };
    // Only the outbox write: a request started now may never finish, and the next visit sends it.
    // A phone closing a tab may fire only `pagehide`.
    const onUnload = () => keepTyped();
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);

    const p = new URLSearchParams(location.search);
    const shared = [p.get("title"), p.get("text"), p.get("url")].filter(Boolean).join("\n");
    if (shared) {
      replaceToNotes();
      void session.createSaved(shared);
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
    };
  }, []);
}
