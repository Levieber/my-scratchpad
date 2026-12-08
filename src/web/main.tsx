import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { shareTokenOf } from "@/shared/pages";
import type { connectBrowserAgent } from "@/web/lib/agent";
import { queryClient } from "@/web/lib/queries";
import { startTheme } from "@/web/lib/theme";

import { App } from "./app";

// A shared note's page shows that note and nothing of the app: a chunk of its own, and no manifest
// or service worker, so a visitor's device neither installs the app nor keeps the note.
const SharedPage = lazy(() =>
  import("@/web/components/share/shared-page").then((m) => ({ default: m.SharedPage })),
);
const shared = shareTokenOf(location.pathname);

// PWA files are served from public/ at runtime; added here so the bundler doesn't try to resolve
// them. (The apple-touch-icon is a static tag in index.html instead: iOS reads it when the page is
// added to the home screen, and the bundler can hand it over as an asset.)
for (const [rel, href] of [
  ...(shared ? [] : ([["manifest", "/manifest.webmanifest"]] as const)),
  ["icon", "/icon.svg"],
] as const) {
  const link = document.createElement("link");
  link.rel = rel;
  link.href = href;
  document.head.append(link);
}

// Only in a browser that offers WebMCP: the bridge loads nowhere else.
const { modelContext } = document as { modelContext?: Parameters<typeof connectBrowserAgent>[0] };
if (modelContext) void import("@/web/lib/agent").then((m) => m.connectBrowserAgent(modelContext));

// Before the first render, so a chosen theme paints from the start.
startTheme();

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    {shared ? (
      <Suspense>
        <SharedPage token={shared} />
      </Suspense>
    ) : (
      <App />
    )}
  </QueryClientProvider>,
);

if (!shared && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
