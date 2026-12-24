import { FolderIcon, PinIcon, PlusIcon } from "lucide-react";

import type { Space } from "@/app/ui/helpers/api";
import { hrefOf, opensElsewhere } from "@/app/ui/helpers/routes";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { SPACE_TAG } from "@/modules/notes/domain/spaces";
import { ProgressMeter } from "@/modules/notes/ui/components/note-meta";
import { ago } from "@/modules/notes/ui/helpers/listing";
import { startNote } from "@/modules/notes/ui/hooks/show-notes.hook";
import { useSpaces } from "@/modules/notes/ui/hooks/spaces.hook";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { ShowAll } from "@/shared/ui/components/content/show-all";
import { Button } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { BUSY_DIM, busyAttrs } from "@/shared/ui/components/messages/busy";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useShowAll } from "@/shared/ui/hooks/show-all.hook";

/**
 * Top-level `kind:space` cards on Home: 2 columns on a phone, up to 4 across wide monitors. A few of
 * them, so that what is recent stays near; the rest at a press.
 */
export function SpacesSection() {
  const { spaces: loaded, stale } = useSpaces();
  const spaces = loaded ?? [];
  const { shown, cut, toggle } = useShowAll(spaces);
  return (
    <PageSection id="spaces" title={t.home.spaces}>
      {!loaded ? (
        <Loading shape="cards" />
      ) : spaces.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-border bg-card p-6 text-center max-wide:p-4">
          <p className="text-sm font-semibold">{t.home.noSpaces}</p>
          <p className="max-w-sm text-caption text-muted-foreground">
            {t.home.tagToPin[0]}{" "}
            <code className="rounded-sm bg-muted px-1 py-0.5 font-mono">{`#${SPACE_TAG}`}</code>{" "}
            {t.home.tagToPin[1]}
          </p>
          <Button variant="outline" size="sm" onClick={() => startNote(SPACE_TAG)}>
            <PlusIcon />
            {t.home.newSpace}
          </Button>
        </div>
      ) : (
        <ul
          data-slot="pad-spaces-grid"
          {...busyAttrs(stale)}
          className={cn(
            BUSY_DIM,
            "grid grid-cols-2 items-stretch gap-3 max-wide:gap-2.5 lg:grid-cols-4",
          )}
        >
          {shown.map((space) => (
            <SpaceCard key={space.id} space={space} />
          ))}
        </ul>
      )}
      {cut && (
        <ShowAll
          all={t.home.showAllSpaces(spaces.length)}
          fewer={t.common.showFewer}
          className="-ml-2 self-start"
          {...toggle}
        />
      )}
    </PageSection>
  );
}

function SpaceCard({ space }: { space: Space }) {
  const href = hrefOf({ page: "notes", q: "", layout: null, note: space.id, view: null });
  return (
    <ClickableCard render={<li />} className="min-w-0 gap-2 p-3.5 max-wide:p-2.5">
      <div className="flex items-start gap-2">
        <FolderIcon
          aria-hidden="true"
          className="mt-0.5 size-4 flex-none text-primary max-wide:hidden"
        />
        <CoverButton
          render={({ children, ...props }) => (
            <a
              {...props}
              href={href}
              onClick={(event) => {
                if (opensElsewhere(event)) return;
                event.preventDefault();
                void openNote(space.id);
              }}
            >
              {children}
            </a>
          )}
        >
          <span className="line-clamp-2 text-sm">{space.title}</span>
        </CoverButton>
        {space.pinned && (
          <PinIcon
            aria-label={t.home.pinned}
            className="mt-1 size-3.5 flex-none text-muted-foreground"
          />
        )}
      </div>
      {space.description && (
        <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
          {space.description}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums">
        <span>{t.home.noteCount(space.note_count)}</span>
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {space.checklist && (
            <ProgressMeter done={space.checklist.done} total={space.checklist.total} />
          )}
          <span>{ago(space.last_activity_at)}</span>
        </span>
      </div>
    </ClickableCard>
  );
}
