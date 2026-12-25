import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { queryClient } from "@/app/ui/helpers/queries";
import { startAuth } from "@/modules/access/ui/helpers/session-gate";
import { SharedFrame, SharedLoading } from "@/modules/sharing/ui/components/shared-frame";
import {
  devRouteOf,
  inviteTokenOf,
  isAppAddress,
  resetTokenOf,
  shareTokenOf,
} from "@/shared/domain/pages";
import { BootEnd } from "@/shared/ui/components/frame/boot-end";
import { ErrorBoundary } from "@/shared/ui/components/messages/error-boundary";
import { PageLoading } from "@/shared/ui/components/messages/loading";
import { NotFoundScreen } from "@/shared/ui/components/messages/not-found-screen";
import { UncaughtNotice } from "@/shared/ui/components/messages/uncaught-notice";
import { lang } from "@/shared/ui/helpers/lang";
import { startTheme } from "@/shared/ui/helpers/theme";
import { watchUncaught } from "@/shared/ui/helpers/uncaught";

import { App } from "./app";

// Dev-only workbench (`/_dev/*`): omitted from production builds by the NODE_ENV define in
// scripts/builds.ts, matching Devtools in app/ui/app.tsx.
const DevWorkbench =
  process.env.NODE_ENV !== "production"
    ? lazy(() =>
        import("@/app/ui/components/dev/dev-workbench").then((m) => ({ default: m.DevWorkbench })),
      )
    : null;
const dev = process.env.NODE_ENV !== "production" && devRouteOf(location.pathname) !== null;

// A shared note's page shows that note and nothing of the app: a chunk of its own, and no manifest
// or service worker, so a visitor's device neither installs the app nor keeps the note.
const SharedPage = lazy(() =>
  import("@/modules/sharing/ui/components/shared-page").then((m) => ({ default: m.SharedPage })),
);
const InvitePage = lazy(() =>
  import("@/modules/access/ui/components/invite-page").then((m) => ({ default: m.InvitePage })),
);
const ResetPage = lazy(() =>
  import("@/modules/access/ui/components/reset-page").then((m) => ({ default: m.ResetPage })),
);
const shared = dev ? null : shareTokenOf(location);
const invite = dev ? null : inviteTokenOf(location);
const reset = dev ? null : resetTokenOf(location);
// Someone with a link, who sees its page and nothing of the app.
const visiting = shared !== null || invite !== null || reset !== null;
// An address that is none of the app's: said by a page that asks the server nothing, so it shows
// signed out and offline too (the worker serves the app at any address offline).
const missing = !dev && !isAppAddress(location.pathname);

// PWA files are served from public/ at runtime; added here so the bundler doesn't try to resolve
// them. (The apple-touch-icon is a static tag in index.html instead: iOS reads it when the page is
// added to the home screen, and the bundler can hand it over as an asset.)
for (const [rel, href] of [
  ...(visiting || dev || missing ? [] : ([["manifest", "/manifest.webmanifest"]] as const)),
  ["icon", "/icon.svg"],
] as const) {
  const link = document.createElement("link");
  link.rel = rel;
  link.href = href;
  document.head.append(link);
}

// Before the first render, so a chosen theme paints from the start.
startTheme();
document.documentElement.lang = lang;
watchUncaught();
if (!missing) startAuth();
if (!visiting && !dev && !missing) {
  try {
    sessionStorage.setItem("pad-in-app", "1");
  } catch {}
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    {dev && DevWorkbench ? (
      <Suspense>
        <DevWorkbench />
      </Suspense>
    ) : missing ? (
      <NotFoundScreen />
    ) : (
      <QueryClientProvider client={queryClient}>
        {shared !== null ? (
          <Suspense
            fallback={
              <SharedFrame>
                <SharedLoading code />
              </SharedFrame>
            }
          >
            <SharedPage token={shared} />
          </Suspense>
        ) : invite !== null ? (
          <Suspense fallback={<PageLoading />}>
            <InvitePage token={invite} />
          </Suspense>
        ) : reset !== null ? (
          <Suspense fallback={<PageLoading />}>
            <ResetPage token={reset} />
          </Suspense>
        ) : (
          <App />
        )}
      </QueryClientProvider>
    )}
    <UncaughtNotice />
    <BootEnd />
  </ErrorBoundary>,
);

// From one link to another only what follows `#` changes, which loads no page by itself. From one
// heading of a shared note to another the link is the same: its page goes there (shared-page.tsx).
if (visiting)
  addEventListener("hashchange", () => {
    if (shared === null || shareTokenOf(location) !== shared) location.reload();
  });

if (!visiting && !dev && !missing && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
