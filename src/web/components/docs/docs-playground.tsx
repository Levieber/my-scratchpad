import { ArrowLeftIcon } from "lucide-react";
import { useMemo } from "react";

import { AUTHORING_LANG } from "@/shared/authoring-errors";
import { withOwnBlocks } from "@/shared/components";
import type { SharedNote } from "@/shared/domain";
import { PLAYGROUND_LIMITS, type PlaygroundProblem } from "@/shared/playground";
import { NoteMarkdown } from "@/web/components/editor/note-markdown";
import { renderLiveComponent, renderSharedComponent } from "@/web/components/notes/note-components";
import { NoteInputsContext } from "@/web/components/notes/note-inputs";
import { DateField } from "@/web/components/shell/date-field";
import { FormField } from "@/web/components/shell/form-field";
import { IconButton } from "@/web/components/shell/icon-button";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { Notice } from "@/web/components/shell/notice";
import { Page, PageHeader, PageSection } from "@/web/components/shell/page";
import { Input, Textarea } from "@/web/components/shell/text-input";
import { RailToggle } from "@/web/components/shell/workspace-rail";
import { usePlayground } from "@/web/hooks/docs.hook";
import { openDoc } from "@/web/hooks/route.hook";
import { useStore } from "@/web/hooks/store.hook";
import { t } from "@/web/lib/lang";
import type { RenderedBlock } from "@/web/lib/note-markdown";
import { type PlaygroundDraft, playgroundDraft } from "@/web/lib/playground-draft";

const says = t.docs.playground;
const INPUTS = { inputs: [], set: () => false };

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
        <Written draft={draft} untitled={untitled} />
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

function Written({ draft, untitled }: { draft: PlaygroundDraft; untitled: number }) {
  const change = (patch: Partial<PlaygroundDraft>) => playgroundDraft.set({ ...draft, ...patch });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FormField
        label={says.samples}
        hint={says.samplesHint}
        error={untitled ? says.untitled(untitled) : undefined}
      >
        <Textarea
          rows={4}
          spellCheck={false}
          value={draft.samples}
          onValueChange={(samples) => change({ samples })}
        />
      </FormField>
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
          onValueChange={(today) => change({ today })}
        />
      </FormField>
    </div>
  );
}

function Problems({ problems }: { problems: readonly PlaygroundProblem[] }) {
  if (!problems.length) return null;
  return (
    <section aria-label={says.problems} className="flex flex-col gap-2">
      {problems.map(({ component, line, reason }) => (
        <Notice key={`${line} ${reason}`} tone="error">
          <strong className="font-semibold">{`${component} (${says.line(line)}): `}</strong>
          <span lang={AUTHORING_LANG}>{reason}</span>
        </Notice>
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

/** The text as a note shows it. To look at: its notes have no page to open, and nothing is sent. */
function Shown({ note, body }: { note: SharedNote; body: string }) {
  const render = useMemo(() => {
    const [shared, own] = [renderSharedComponent(note), renderLiveComponent(true, "playground")];
    return (block: RenderedBlock) => (block.status === "placeholder" ? shared(block) : own(block));
  }, [note]);
  return (
    <div
      data-slot="pad-playground-shown"
      inert
      className="min-w-0 overflow-x-auto rounded-lg border border-border bg-card p-4"
    >
      <NoteInputsContext.Provider value={INPUTS}>
        <NoteMarkdown body={withOwnBlocks(note.body, body)} renderComponent={render} />
      </NoteInputsContext.Provider>
    </div>
  );
}
