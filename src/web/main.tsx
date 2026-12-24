import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { devRouteOf, inviteTokenOf, isAppAddress, shareTokenOf } from "@/shared/domain/pages";
import { BootEnd } from "@/web/components/shell/boot-end";
import { ErrorBoundary } from "@/web/components/shell/error-boundary";
import { PageLoading } from "@/web/components/shell/loading";
import { NotFoundScreen } from "@/web/components/shell/not-found-screen";
import { UncaughtNotice } from "@/web/components/shell/uncaught-notice";
import { lang } from "@/web/lib/lang";
import { queryClient } from "@/web/lib/queries";
import { startAuth } from "@/web/lib/session-gate";
import { startTheme } from "@/web/lib/theme";
import { watchUncaught } from "@/web/lib/uncaught";

import { App } from "./app";

// Dev-only workbench (`/_dev/*`): omitted from production builds by the NODE_ENV define in
// scripts/builds.ts, matching Devtools in web/app.tsx.
const DevWorkbench =
  process.env.NODE_ENV !== "production"
    ? lazy(() =>
        import("@/web/components/dev/dev-workbench").then((m) => ({ default: m.DevWorkbench })),
      )
    : null;
const dev = process.env.NODE_ENV !== "production" && devRouteOf(location.pathname) !== null;

// A shared note's page shows that note and nothing of the app: a chunk of its own, and no manifest
// or service worker, so a visitor's device neither installs the app nor keeps the note.
const SharedPage = lazy(() =>
  import("@/web/components/share/shared-page").then((m) => ({ default: m.SharedPage })),
);
const InvitePage = lazy(() =>
  import("@/web/components/users/invite-page").then((m) => ({ default: m.InvitePage })),
);
const shared = dev ? null : shareTokenOf(location);
const invite = dev ? null : inviteTokenOf(location);
// Someone with a link, who sees its page and nothing of the app.
const visiting = shared !== null || invite !== null;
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
          <Suspense fallback={<PageLoading />}>
            <SharedPage token={shared} />
          </Suspense>
        ) : invite !== null ? (
          <Suspense fallback={<PageLoading />}>
            <InvitePage token={invite} />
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

// From one link to another only what follows `#` changes, which loads no page by itself.
if (visiting) addEventListener("hashchange", () => location.reload());

if (!visiting && !dev && !missing && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
