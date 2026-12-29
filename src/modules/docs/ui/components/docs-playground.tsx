import { ArrowLeftIcon } from "lucide-react";
import { useMemo } from "react";

import { timeZone } from "@/app/ui/helpers/time-zone";
import { openDoc } from "@/app/ui/hooks/route.hook";
import { AUTHORING_LANG } from "@/modules/blocks/domain/authoring-errors";
import { withOwnBlocks } from "@/modules/blocks/domain/components";
import {
  renderLiveComponent,
  renderSharedComponent,
} from "@/modules/blocks/ui/components/note-components";
import type { RenderedBlock } from "@/modules/blocks/ui/helpers/note-markdown";
import { PLAYGROUND_LIMITS } from "@/modules/docs/domain/playground";
import { DocsSamples } from "@/modules/docs/ui/components/docs-samples";
import { DocsShown } from "@/modules/docs/ui/components/docs-shown";
import { type PlaygroundDraft, playgroundDraft } from "@/modules/docs/ui/helpers/playground-draft";
import { usePlayground } from "@/modules/docs/ui/hooks/docs.hook";
import { NoteMarkdown } from "@/modules/editor/ui/components/note-markdown";
import type { SharedNote } from "@/shared/domain/domain";
import type { Problem } from "@/shared/domain/problems";
import { DateField } from "@/shared/ui/components/controls/date-field";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

const says = t.docs.playground;

/** Components, formulas and searches tried on sample notes, the result beside them. */
export function DocsPlayground() {
  const draft = useStore(playgroundDraft);
  const { result, over, untitled, failure } = usePlayground(draft);
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={says.title}
          leading={
            <div className="flex flex-none items-center gap-1">
              <RailToggle />
              <IconButton label={t.docs.all} onClick={() => openDoc(null)}>
                <ArrowLeftIcon />
              </IconButton>
            </div>
          }
        />
      }
      className="gap-5"
    >
      <p className="text-sm text-muted-foreground">{says.summary}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(22rem,100%),1fr))] items-start gap-6">
        <Written draft={draft} />
        <div className="flex min-w-0 flex-col gap-5">
          {over && <Notice tone="warning">{says.over[over](PLAYGROUND_LIMITS[over])}</Notice>}
          {failure && <Notice tone="error">{failure}</Notice>}
          {result ? (
            <>
              <Problems problems={result.problems} />
              {result.found && <Found found={result.found} />}
              <PageSection title={t.docs.shown}>
                {result.note?.body.trim() ? (
                  <Shown note={result.note} body={result.body} />
                ) : (
                  <ListMessage>{says.nothing}</ListMessage>
                )}
              </PageSection>
            </>
          ) : (
            !over && !untitled && !failure && <Loading shape="rows" />
          )}
        </div>
      </div>
    </Page>
  );
}

function Written({ draft }: { draft: PlaygroundDraft }) {
  const change = (patch: Partial<PlaygroundDraft>) => playgroundDraft.set({ ...draft, ...patch });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DocsSamples samples={draft.samples} onChange={(samples) => change({ samples })} />
      <FormField label={says.body}>
        <Textarea
          rows={8}
          spellCheck={false}
          className="font-mono"
          value={draft.body}
          onValueChange={(body) => change({ body })}
        />
      </FormField>
      <FormField label={says.query} hint={says.queryHint}>
        <Input
          type="search"
          spellCheck={false}
          value={draft.query}
          onValueChange={(query) => change({ query })}
        />
      </FormField>
      <FormField label={says.today}>
        <DateField
          label={says.today}
          value={draft.today}
          timeZone={timeZone()}
          onValueChange={(today) => change({ today })}
        />
      </FormField>
    </div>
  );
}

function Problems({ problems }: { problems: readonly Problem[] }) {
  if (!problems.length) return null;
  return (
    <section aria-label={says.problems} className="flex flex-col gap-2">
      {problems.map(({ component, line, message }) => (
        <AlertCard
          key={`${line} ${message}`}
          slot="pad-playground-problem"
          tone="error"
          title={`${component} (${says.line(line ?? 1)})`}
        >
          <span role="alert" lang={AUTHORING_LANG}>
            {message}
          </span>
        </AlertCard>
      ))}
    </section>
  );
}

function Found({ found }: { found: readonly { title: string; tags: readonly string[] }[] }) {
  return (
    <PageSection title={says.found}>
      {found.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
          {found.map(({ title, tags }) => (
            <li key={title} className="flex flex-col px-3 py-2 wrap-anywhere">
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-caption text-muted-foreground">
                {tags.map((tag) => `#${tag}`).join(" ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ListMessage>{says.foundNone}</ListMessage>
      )}
    </PageSection>
  );
}

/** The text as a note shows it. */
function Shown({ note, body }: { note: SharedNote; body: string }) {
  const render = useMemo(() => {
    const [shared, own] = [renderSharedComponent(note), renderLiveComponent(true, "playground")];
    return (block: RenderedBlock) => (block.status === "placeholder" ? shared(block) : own(block));
  }, [note]);
  return (
    <DocsShown slot="pad-playground-shown" className="rounded-lg border border-border bg-card p-4">
      <NoteMarkdown body={withOwnBlocks(note.body, body)} renderComponent={render} />
    </DocsShown>
  );
}
