import {
  ChevronRightIcon,
  ExternalLinkIcon,
  InfoIcon,
  PlusIcon,
  SearchIcon,
  Share2Icon,
  Trash2Icon,
  WifiOffIcon,
} from "lucide-react";
import { useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { QuietButton, QuietLink, QuietLinkButton } from "@/shared/ui/components/content/quiet";
import { ShowAll } from "@/shared/ui/components/content/show-all";
import { Button, LinkButton } from "@/shared/ui/components/controls/button";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { Notice } from "@/shared/ui/components/messages/notice";
import { Hint, Kbd } from "@/shared/ui/components/overlays/hint";
import { cn } from "@/shared/ui/helpers/utils";

export function ActionsSection() {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);

  return (
    <PageSection
      id="actions"
      title="Actions & links"
      description="Buttons, icon actions, disclosures, quiet chrome links, and keyboard hints."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Button & LinkButton" note="variants, sizes, destructive, disabled">
          <StateRow label="Variants">
            <Button>Primary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="link">Link</Button>
            <LinkButton href="/_dev/prototypes" variant="outline">
              <ExternalLinkIcon />
              LinkButton
            </LinkButton>
          </StateRow>
          <StateRow label="Destructive">
            <Button destructive>
              <Trash2Icon />
              Delete
            </Button>
            <Button variant="outline" destructive>
              Revoke link
            </Button>
            <Button variant="ghost" destructive>
              Remove
            </Button>
          </StateRow>
          <StateRow label="Pending (waiting on the server)">
            <Button variant="outline" pending>
              <PlusIcon />
              Restore
            </Button>
            <Button pending>Sign in</Button>
            <Button variant="outline" destructive pending>
              Revoke link
            </Button>
          </StateRow>
          <StateRow label="Notices (icon and words, never color alone)">
            <Notice tone="working">Signing out Chrome on Linux…</Notice>
            <Notice tone="success">Restored “Trip”</Notice>
            <Notice tone="warning" icon={WifiOffIcon}>
              Restoring needs the server.
            </Notice>
            <Notice tone="error">That token didn’t work.</Notice>
          </StateRow>
          <StateRow label="Alert cards (what stays wrong until it is fixed)">
            <AlertCard slot="pad-demo-alert" tone="warning">
              “autor:bob” is searched as text.
            </AlertCard>
            <AlertCard slot="pad-demo-alert" tone="error" title="pad-stat">
              Missing required field “query”.
            </AlertCard>
          </StateRow>
          <StateRow label="Sizes & disabled">
            <Button variant="outline" size="xs">
              Extra small
            </Button>
            <Button variant="outline" size="sm">
              Small
            </Button>
            <Button variant="outline" size="default">
              Default
            </Button>
            <Button variant="outline" size="lg">
              Large
            </Button>
            <Button disabled>Disabled primary</Button>
            <Button variant="outline" disabled>
              Disabled outline
            </Button>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="IconButton & Hint" note="default, destructive, disabled, keys">
          <StateRow label="Icon buttons with tooltips">
            <IconButton label="New note" keys="Ctrl+Alt+N">
              <PlusIcon />
            </IconButton>
            <IconButton label="Search notes" variant="outline" keys="Mod+K">
              <SearchIcon />
            </IconButton>
            <IconButton label="Share note" variant="outline">
              <Share2Icon />
            </IconButton>
            <IconButton label="Delete item" destructive>
              <Trash2Icon />
            </IconButton>
            <IconButton label="Disabled icon action" disabled>
              <InfoIcon />
            </IconButton>
          </StateRow>
          <StateRow label="Hint & Kbd">
            <Hint label="Focus search" keys="Mod+K">
              <Button variant="outline" size="sm">
                Hover or focus for hint
              </Button>
            </Hint>
            <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
              Shortcut: <Kbd>Ctrl</Kbd> <Kbd>K</Kbd>
            </span>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="DisclosureButton & ShowAll" note="collapsed, expanded">
          <StateRow label="Interactive disclosure">
            <DisclosureButton
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              <ChevronRightIcon className={cn("transition-transform", expanded && "rotate-90")} />
              {expanded ? "Hide details" : "Show details"}
            </DisclosureButton>
            <DisclosureButton
              label="Toggle branch preview"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              <ChevronRightIcon className={cn("transition-transform", expanded && "rotate-90")} />
            </DisclosureButton>
            <DisclosureButton size="sm" aria-expanded={false} disabled>
              Disabled disclosure
            </DisclosureButton>
          </StateRow>
          {expanded && (
            <p className="text-caption text-muted-foreground">
              Disclosure content stays flat while expanded (`aria-expanded=&quot;true&quot;`).
            </p>
          )}
          <StateRow label="ShowAll">
            <ShowAll all="Show all 12 items" open={showAll} onOpenChange={setShowAll} />
            <ShowAll all="Show all 8 spaces" open onOpenChange={() => {}} />
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="Quiet links & buttons" note="chrome links, muted actions">
          <StateRow label="QuietLink, QuietLinkButton & QuietButton">
            <QuietLink href="/_dev/prototypes">QuietLink to prototypes</QuietLink>
            <QuietLinkButton onClick={() => {}}>QuietLinkButton action</QuietLinkButton>
            <QuietButton>
              <PlusIcon />
              QuietButton
            </QuietButton>
            <QuietButton disabled>Disabled quiet</QuietButton>
          </StateRow>
        </ShowcaseCard>
      </div>
    </PageSection>
  );
}
