import { ArrowLeftIcon, ComponentIcon } from "lucide-react";

import { PROTOTYPES, prototypeBySlug } from "@/app/ui/components/dev/prototypes/registry";
import { opensElsewhere } from "@/app/ui/helpers/routes";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

export function PrototypesView({
  slug,
  bare = false,
  state,
  onNavigate,
}: {
  slug: string | null;
  bare?: boolean;
  state?: string | undefined;
  onNavigate: (path: string) => void;
}) {
  if (slug !== null) {
    const entry = prototypeBySlug(slug);
    if (entry) {
      const Screen = entry.Component;
      return <Screen bare={bare} state={state} />;
    }
    return (
      <Page
        width="wide"
        header={
          <PageHeader leading={bare ? undefined : <RailToggle />} title="Prototype not found" />
        }
      >
        <div className="flex flex-col items-start gap-3">
          <ListMessage className="px-0">No prototype is registered at “{slug}”.</ListMessage>
          <Button variant="outline" onClick={() => onNavigate("/_dev/prototypes")}>
            <ArrowLeftIcon />
            Back to prototypes
          </Button>
        </div>
      </Page>
    );
  }

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Prototypes"
          actions={[{ value: "components", label: "Components", icon: <ComponentIcon /> }]}
          onAction={(value) => {
            if (value === "components") onNavigate("/_dev/components");
          }}
        />
      }
    >
      <PageSection
        id="registered"
        title="Registered prototypes"
        description="Temporary dev-only screens built with real shared/ui/components/ components and sample data. Register new entries in src/app/ui/components/dev/prototypes/registry.ts and open /_dev/prototypes/<slug> (append ?bare=1 to hide the workbench rail for screenshots)."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PROTOTYPES.map((entry) => {
            const href = `/_dev/prototypes/${encodeURIComponent(entry.slug)}`;
            return (
              <ClickableCard key={entry.slug} className="gap-2 p-4 max-wide:p-3">
                <div className="flex items-start justify-between gap-2">
                  <CoverButton
                    render={(props) => (
                      <a
                        {...props}
                        href={href}
                        onClick={(event) => {
                          if (opensElsewhere(event)) return;
                          event.preventDefault();
                          onNavigate(href);
                        }}
                      >
                        {entry.title}
                      </a>
                    )}
                  />
                  <MetaBadge variant="muted" className="relative z-10 flex-none font-mono">
                    {entry.slug}
                  </MetaBadge>
                </div>
                <p className="text-caption text-muted-foreground">{entry.description}</p>
              </ClickableCard>
            );
          })}
        </div>
      </PageSection>
    </Page>
  );
}
