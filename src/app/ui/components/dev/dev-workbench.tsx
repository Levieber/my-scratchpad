import { ArrowLeftIcon, ComponentIcon, FileCodeIcon, LayoutTemplateIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ComponentsView } from "@/app/ui/components/dev/components-view";
import { PrototypesView } from "@/app/ui/components/dev/prototypes-view";
import { PROTOTYPES, prototypeBySlug } from "@/app/ui/components/dev/prototypes/registry";
import { devRouteOf } from "@/shared/domain/pages";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailItem } from "@/shared/ui/components/frame/rail-item";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import { Workspace, WorkspaceRail } from "@/shared/ui/components/frame/workspace-rail";
import { CrashScreen } from "@/shared/ui/components/messages/crash-screen";
import { NotFoundScreen } from "@/shared/ui/components/messages/not-found-screen";
import { Toaster } from "@/shared/ui/components/messages/toaster";
import { TooltipProvider } from "@/shared/ui/components/overlays/hint";
import { theme } from "@/shared/ui/helpers/theme";
import { useStore } from "@/shared/ui/hooks/store.hook";

const readLocation = () => ({ pathname: location.pathname, search: location.search });

/**
 * Dev-only workbench (`/_dev/components`, `/_dev/prototypes`, `/_dev/prototypes/<slug>`).
 * Never reaches production builds: main.tsx gates the lazy import behind `NODE_ENV !== "production"`.
 */
export function DevWorkbench() {
  const chosen = useStore(theme);
  const [loc, setLoc] = useState(readLocation);
  const [protosOpen, setProtosOpen] = useState(true);

  const navigate = useCallback((path: string) => {
    if (path !== `${location.pathname}${location.search}`) {
      history.pushState(null, "", path);
    }
    setLoc(readLocation());
  }, []);

  useEffect(() => {
    const onPop = () => setLoc(readLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const parsed = devRouteOf(loc.pathname) ?? { view: "components" as const };

  // `/_dev` lands on `/_dev/components` cleanly without an extra history entry.
  useEffect(() => {
    if (parsed.view === "index") {
      history.replaceState(null, "", `/_dev/components${loc.search}`);
    }
  }, [parsed.view, loc.search]);

  const active = parsed.view === "index" ? { view: "components" as const } : parsed;
  const params = new URLSearchParams(loc.search);
  const bare = params.get("bare") === "1";
  const prototypeEntry =
    active.view === "prototypes" && active.slug ? prototypeBySlug(active.slug) : undefined;
  const fullscreen =
    active.view === "prototypes" && (bare || prototypeEntry?.frame === "fullscreen");

  // Each of these fills the window and is the page's `main`, so it can't be a card among others.
  const screen = active.view === "components" ? params.get("screen") : null;
  if (screen === "crash") return <CrashScreen onReload={() => navigate("/_dev/components")} />;
  if (screen === "not-found") return <NotFoundScreen />;

  const content =
    active.view === "prototypes" ? (
      <PrototypesView
        slug={active.slug}
        bare={fullscreen}
        state={params.get("state") ?? undefined}
        onNavigate={navigate}
      />
    ) : (
      <ComponentsView onNavigate={navigate} />
    );

  return (
    <TooltipProvider delay={400}>
      <div className="h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        {fullscreen ? (
          content
        ) : (
          <Workspace>
            <WorkspaceRail
              header={
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="truncate text-sm font-semibold">Workbench</span>
                  <MetaBadge variant="secondary">dev</MetaBadge>
                </div>
              }
              lead={
                <RailGroup>
                  <RailItem
                    href="/_dev/components"
                    icon={<ComponentIcon />}
                    current={active.view === "components"}
                    onNavigate={() => navigate("/_dev/components")}
                  >
                    Components
                  </RailItem>
                  <RailItem
                    href="/_dev/prototypes"
                    icon={<LayoutTemplateIcon />}
                    count={PROTOTYPES.length}
                    current={active.view === "prototypes" && active.slug === null}
                    onNavigate={() => navigate("/_dev/prototypes")}
                  >
                    Prototypes
                  </RailItem>
                </RailGroup>
              }
              utilities={
                <RailItem href="/" icon={<ArrowLeftIcon />}>
                  Back to app
                </RailItem>
              }
              footer={
                <div className="flex items-center justify-between gap-2">
                  <span>Dev only</span>
                  <ThemeSwitcher />
                </div>
              }
            >
              <RailGroup
                label="Prototypes"
                count={PROTOTYPES.length}
                open={protosOpen}
                onOpenChange={setProtosOpen}
              >
                {PROTOTYPES.map((entry) => {
                  const href = `/_dev/prototypes/${encodeURIComponent(entry.slug)}`;
                  return (
                    <RailItem
                      key={entry.slug}
                      href={href}
                      icon={<FileCodeIcon />}
                      current={active.view === "prototypes" && active.slug === entry.slug}
                      onNavigate={() => navigate(href)}
                    >
                      {entry.title}
                    </RailItem>
                  );
                })}
              </RailGroup>
            </WorkspaceRail>
            {content}
          </Workspace>
        )}
      </div>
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
  );
}
