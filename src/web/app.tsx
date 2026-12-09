import { lazy, Suspense } from "react";

import { DeleteDialog } from "@/web/components/editor/delete-dialog";
import { ShareDialog } from "@/web/components/notes/share-dialog";
import { TooltipProvider } from "@/web/components/shell/hint";
import { Shell } from "@/web/components/shell/shell";
import { Toaster } from "@/web/components/shell/toaster";
import { TokenDialog } from "@/web/components/shell/token-dialog";
import { VersionNotice } from "@/web/components/shell/version-notice";
import { NameViewDialog } from "@/web/components/views/name-view";
import {
  ChangeSearchDialog,
  DeleteViewDialog,
  RenameViewDialog,
} from "@/web/components/views/view-dialogs";
import { SearchProvider } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import { theme } from "@/web/lib/theme";

// Query's devtools in development only: the production build drops this import unread.
const Devtools =
  process.env.NODE_ENV === "production"
    ? () => null
    : lazy(() =>
        import("@tanstack/react-query-devtools").then((m) => ({ default: m.ReactQueryDevtools })),
      );

/** The providers, the shell, and what overlays it (dialogs, toasts), portalled to the body. */
export function App() {
  const chosen = useStore(theme);
  return (
    <SearchProvider>
      <TooltipProvider delay={400}>
        <Shell />
        <TokenDialog />
        <DeleteDialog />
        <ShareDialog />
        <NameViewDialog />
        <RenameViewDialog />
        <ChangeSearchDialog />
        <DeleteViewDialog />
        <VersionNotice />
        {/* Above the home indicator and beside a notch, wherever the phone puts them. */}
        {/* The toasts follow the theme chosen here, which may not be the device's. */}
        <Toaster
          theme={chosen}
          position="bottom-center"
          mobileOffset={{
            bottom: "max(16px, env(safe-area-inset-bottom))",
            left: "max(16px, env(safe-area-inset-left))",
            right: "max(16px, env(safe-area-inset-right))",
          }}
        />
      </TooltipProvider>
      <Suspense>
        <Devtools buttonPosition="bottom-left" />
      </Suspense>
    </SearchProvider>
  );
}
