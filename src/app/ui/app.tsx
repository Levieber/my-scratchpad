import { lazy, Suspense } from "react";

import { Shell } from "@/app/ui/components/frame/shell";
import { VersionNotice } from "@/app/ui/components/messages/version-notice";
import { ConsentScreen } from "@/modules/access/ui/components/consent-screen";
import { SignInScreen } from "@/modules/access/ui/components/sign-in-screen";
import { authState } from "@/modules/access/ui/helpers/session-gate";
import { useSignIn } from "@/modules/access/ui/hooks/sign-in.hook";
import { DeleteDialog } from "@/modules/editor/ui/components/delete-dialog";
import { ShareDialog } from "@/modules/sharing/ui/components/share-dialog";
import { NameViewDialog } from "@/modules/views/ui/components/name-view";
import {
  ChangeSearchDialog,
  DeleteViewDialog,
  RenameViewDialog,
} from "@/modules/views/ui/components/view-dialogs";
import { isOAuthPage } from "@/shared/domain/pages";
import { ActionStatus } from "@/shared/ui/components/messages/action-status";
import { Toaster } from "@/shared/ui/components/messages/toaster";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";
import { theme } from "@/shared/ui/helpers/theme";
import { useStore } from "@/shared/ui/hooks/store.hook";

// Query's devtools in development only: the production build drops this import unread.
const Devtools =
  process.env.NODE_ENV === "production"
    ? () => null
    : lazy(() =>
        import("@tanstack/react-query-devtools").then((m) => ({ default: m.ReactQueryDevtools })),
      );

function SignIn() {
  return <SignInScreen handlers={useSignIn()} />;
}

/** The consent screen alone, with the providers and toasts it needs: no workspace around it. */
function Consent() {
  const chosen = useStore(theme);
  return (
    <TooltipProvider delay={400}>
      <ConsentScreen />
      <Toaster theme={chosen} position="bottom-center" />
    </TooltipProvider>
  );
}

/** The app, or the sign-in screen in its place: nothing of the app mounts while signed out. */
export function App() {
  const auth = useStore(authState);
  return (
    <>
      {auth === "out" ? <SignIn /> : isOAuthPage(location.pathname) ? <Consent /> : <SignedIn />}
      <ActionStatus />
    </>
  );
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
