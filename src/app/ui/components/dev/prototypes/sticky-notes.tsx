import { PinIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import type { PrototypeProps } from "./starter";
import { PINS } from "./stationery-pins-data";
import { COVER_LABELS, type CoverTone, MAX_PINS } from "./stationery-tokens";
import {
  StickyCard,
  type StickyItem,
  type StickyModel,
  StickyReplacePanel,
} from "./sticky-notes-parts";

const INITIAL_ITEMS: StickyItem[] = PINS.filter((p) => p.workspaceId === "personal").map((p) => ({
  ...p,
  quickText: `${p.title}\n${p.excerpt}`,
}));
const TONES = Object.keys(COVER_LABELS) as CoverTone[];

export function StickyNotesPrototype({ bare = false, state = "look" }: PrototypeProps) {
  const seq = useRef(1);
  const [model, setModel] = useState<StickyModel>(state === "kind" ? "kind" : "look");
  const [items, setItems] = useState<StickyItem[]>(
    state === "empty" ? [] : state === "full-limit" ? INITIAL_ITEMS : INITIAL_ITEMS.slice(0, 5),
  );
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftTone, setDraftTone] = useState<CoverTone>("amber");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingSwap, setPendingSwap] = useState<{
    title: string;
    body: string;
    tint: CoverTone;
  } | null>(
    state === "full-limit"
      ? { title: "Check tax receipt PDF before Friday", body: "Upload to Money.", tint: "amber" }
      : null,
  );

  const makeItem = (title: string, body: string, tint: CoverTone): StickyItem => ({
    id: `st-${seq.current++}`,
    workspaceId: "personal",
    title,
    excerpt: body,
    quickText: body,
    tint,
    author: "You",
    updated: "Just now",
  });

  const addSticky = () => {
    const text = draftBody.trim() || draftTitle.trim();
    if (!text) return;
    const title =
      model === "kind" ? text.split("\n")[0]!.slice(0, 60) : draftTitle.trim() || "Untitled pin";
    const body = model === "kind" ? text : draftBody.trim() || "Pinned note";
    if (items.length >= MAX_PINS) {
      setPendingSwap({ title, body, tint: draftTone });
      return;
    }
    setItems((prev) => [makeItem(title, body, draftTone), ...prev]);
    setDraftTitle("");
    setDraftBody("");
    toast.success(model === "kind" ? "Stuck to board" : `Pinned “${title}”`);
  };

  const replaceOne = (dropId: string) => {
    if (!pendingSwap) return;
    const dropped = items.find((i) => i.id === dropId);
    const created = makeItem(pendingSwap.title, pendingSwap.body, pendingSwap.tint);
    setItems((prev) => [created, ...prev.filter((i) => i.id !== dropId)]);
    setPendingSwap(null);
    setDraftTitle("");
    setDraftBody("");
    toast.success(`Swapped in “${created.title}” (removed “${dropped?.title ?? "older"}”)`);
  };

  const cycleTint = (id: string) =>
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, tint: TONES[(TONES.indexOf(item.tint) + 1) % TONES.length]! }
          : item,
      ),
    );

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Sticky notes"
          actions={[
            { value: "limit", label: "Simulate 8/8 full", short: "8/8", icon: <PinIcon /> },
          ]}
          onAction={() => {
            setItems(INITIAL_ITEMS);
            setPendingSwap({
              title: "Verify May bank fee refund",
              body: "Check statement on Monday morning.",
              tint: "sage",
            });
          }}
        />
      }
      toolbar={
        <PageToolbar aria-label="Sticky note model">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<StickyModel>
              aria-label="Sticky model"
              value={model}
              onValueChange={setModel}
            >
              <SegmentedItem value="look">A · Look on any pinned note</SegmentedItem>
              <SegmentedItem value="kind">B · Its own kind (kind:sticky)</SegmentedItem>
            </Segmented>
            <Badge variant={items.length >= MAX_PINS ? "destructive" : "secondary"}>
              {items.length} / {MAX_PINS} pinned
            </Badge>
          </div>
        </PageToolbar>
      }
    >
      <p className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-caption text-muted-foreground">
        {model === "look"
          ? "Model A (Look): Any note can be pinned with a tint; unpinning keeps the note. Schema delta for #198: optional tint on pins."
          : "Model B (Own kind): Single-surface stickies edited right on the board, with Promote and Peel off. Schema delta: kind:sticky or dedicated table."}
      </p>

      {pendingSwap && (
        <StickyReplacePanel
          pendingTitle={pendingSwap.title}
          items={items}
          onReplace={replaceOne}
          onCancel={() => setPendingSwap(null)}
        />
      )}

      <PageSection id="sticky-add" title={model === "look" ? "Pin a note" : "Stick a quick note"}>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {model === "look" && (
              <FormField label="Note title" className="sm:col-span-2">
                <Input value={draftTitle} onValueChange={setDraftTitle} placeholder="Note title…" />
              </FormField>
            )}
            <FormField label="Paper tint">
              <Select
                label="Paper tint"
                value={draftTone}
                options={TONES.map((tone) => ({ value: tone, label: COVER_LABELS[tone] }))}
                onValueChange={(next) => setDraftTone(next as CoverTone)}
              />
            </FormField>
          </div>
          <FormField label={model === "kind" ? "Sticky text" : "Excerpt"}>
            <Textarea
              rows={2}
              value={draftBody}
              onValueChange={setDraftBody}
              placeholder="Jot something short…"
            />
          </FormField>
          <div className="flex justify-end">
            <Button onClick={addSticky}>
              <PlusIcon />
              {model === "look" ? "Pin note" : "Add sticky"}
            </Button>
          </div>
        </div>
      </PageSection>

      <PageSection id="sticky-board" title={model === "look" ? "Pinned notes" : "Sticky board"}>
        {items.length === 0 ? (
          <ListMessage className="p-0">No stickies yet.</ListMessage>
        ) : (
          <ul className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item) => (
              <StickyCard
                key={item.id}
                item={item}
                model={model}
                editing={model === "kind" && editingId === item.id}
                onStartEdit={() => setEditingId(item.id)}
                onStopEdit={() => setEditingId(null)}
                onTextChange={(next) =>
                  setItems((prev) =>
                    prev.map((x) =>
                      x.id === item.id
                        ? { ...x, quickText: next, title: next.split("\n")[0] || "Sticky" }
                        : x,
                    ),
                  )
                }
                onCycleTint={() => cycleTint(item.id)}
                onRemove={() => {
                  setItems((prev) => prev.filter((i) => i.id !== item.id));
                  toast(
                    model === "kind" ? `Peeled off “${item.title}”` : `Unpinned “${item.title}”`,
                  );
                }}
              />
            ))}
          </ul>
        )}
      </PageSection>
    </Page>
  );
}
