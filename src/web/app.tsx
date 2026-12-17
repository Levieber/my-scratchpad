import { lazy, Suspense } from "react";

import { DeleteDialog } from "@/web/components/editor/delete-dialog";
import { ShareDialog } from "@/web/components/notes/share-dialog";
import { TooltipProvider } from "@/web/components/shell/hint";
import { ListMessage } from "@/web/components/shell/list-message";
import { Shell } from "@/web/components/shell/shell";
import { SignInScreen } from "@/web/components/shell/sign-in-screen";
import { Toaster } from "@/web/components/shell/toaster";
import { VersionNotice } from "@/web/components/shell/version-notice";
import { NameViewDialog } from "@/web/components/views/name-view";
import {
  ChangeSearchDialog,
  DeleteViewDialog,
  RenameViewDialog,
} from "@/web/components/views/view-dialogs";
import { useSignIn } from "@/web/hooks/sign-in.hook";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import { authState } from "@/web/lib/session-gate";
import { theme } from "@/web/lib/theme";

// Query's devtools in development only: the production build drops this import unread.
const Devtools =
  process.env.NODE_ENV === "production"
    ? () => null
    : lazy(() =>
        import("@tanstack/react-query-devtools").then((m) => ({ default: m.ReactQueryDevtools })),
      );

function SignIn() {
  return <SignInScreen onSignIn={useSignIn()} />;
}

/** The app, or the sign-in screen in its place: nothing of the app mounts while signed out. */
export function App() {
  const auth = useStore(authState);
  if (auth === "out") return <SignIn />;
  if (auth === "unknown")
    return (
      <ListMessage render={<output />} className="block text-center">
        {t.common.loading}
      </ListMessage>
    );
  return <SignedIn />;
}

/** The providers, the shell, and what overlays it (dialogs, toasts), portalled to the body. */
function SignedIn() {
  const chosen = useStore(theme);
  return (
    <>
      <TooltipProvider delay={400}>
        <Shell />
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
    </>
  );
}
