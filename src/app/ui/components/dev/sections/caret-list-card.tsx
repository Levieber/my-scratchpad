import { FileTextIcon, HeadingIcon, ListTodoIcon, SearchIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { type CaretNavKey, stepCaretIndex } from "@/modules/editor/ui/helpers/link-picker";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import {
  caretActiveId,
  CaretList,
  type CaretListOption,
} from "@/shared/ui/components/controls/caret-list";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Textarea } from "@/shared/ui/components/controls/text-input";

const CARET_ITEMS: readonly CaretListOption[] = [
  {
    id: "n1",
    label: "Design tokens",
    secondary: "Product / System · #design #tokens",
    icon: <FileTextIcon aria-hidden="true" />,
  },
  {
    id: "n2",
    label: "Release checklist",
    secondary: "Engineering · #release #ops",
    icon: <ListTodoIcon aria-hidden="true" />,
    badge: <MetaBadge variant="muted">Task</MetaBadge>,
  },
  {
    id: "n3",
    label: "Heading 2",
    secondary: "Insert a section heading",
    icon: <HeadingIcon aria-hidden="true" />,
    badge: <MetaBadge variant="outline">/h2</MetaBadge>,
  },
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `n${i + 4}`,
    label: `Quarterly plan ${i + 1}`,
    secondary: i % 2 === 0 ? "Engineering · #planning" : "Personal · #notes",
  })),
];

export function CaretListCard() {
  const [caretText, setCaretText] = useState("See [[");
  const [caretMode, setCaretMode] = useState<"closed" | "items" | "empty">("closed");
  const [caretActive, setCaretActive] = useState(0);
  const [caretStatus, setCaretStatus] = useState("");
  const caretRef = useRef<HTMLTextAreaElement>(null);
  const caretListId = useId();

  const caretOpen = caretMode !== "closed";
  const caretItems = caretMode === "empty" ? [] : CARET_ITEMS;
  const caretLit = Math.min(caretActive, caretItems.length);

  return (
    <ShowcaseCard title="CaretList" note="structured options, scrollable, empty state, footer">
      <FormField label="Draft with wiki-link">
        <Textarea
          ref={caretRef}
          value={caretText}
          onValueChange={setCaretText}
          rows={2}
          aria-autocomplete="list"
          aria-controls={caretOpen ? caretListId : undefined}
          aria-activedescendant={
            caretOpen ? caretActiveId(caretListId, caretLit, caretItems.length, true) : undefined
          }
          onKeyDown={(e) => {
            if (!caretOpen) return;
            if (
              e.key === "ArrowDown" ||
              e.key === "ArrowUp" ||
              e.key === "PageDown" ||
              e.key === "PageUp"
            ) {
              e.preventDefault();
              setCaretActive((i) =>
                stepCaretIndex(i, e.key as CaretNavKey, caretItems.length, true),
              );
            } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
              e.preventDefault();
              if (caretLit === caretItems.length) {
                setCaretStatus("Opened Browse all…");
                setCaretMode("closed");
              } else {
                const picked = caretItems[caretLit];
                if (picked) {
                  setCaretText((cur) => `${cur}${picked.label}]] `);
                  setCaretMode("closed");
                }
              }
            } else if (e.key === "Escape") {
              setCaretMode("closed");
            }
          }}
        />
      </FormField>
      <StateRow label="Caret popup">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setCaretActive(0);
            setCaretMode((v) => (v === "items" ? "closed" : "items"));
            caretRef.current?.focus();
          }}
        >
          {caretMode === "items" ? "Hide caret list" : "Show caret list"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setCaretActive(0);
            setCaretMode((v) => (v === "empty" ? "closed" : "empty"));
            caretRef.current?.focus();
          }}
        >
          {caretMode === "empty" ? "Hide empty state" : "Show empty state"}
        </Button>
      </StateRow>
      {caretStatus && <p className="text-xs text-muted-foreground">{caretStatus}</p>}
      {caretOpen && (
        <CaretList
          id={caretListId}
          label="Sample link suggestions"
          textarea={caretRef}
          from={caretText.length}
          scrolled={0}
          items={caretItems}
          active={caretLit}
          emptyMessage="No matching notes"
          onPick={(item) => {
            setCaretText((cur) => `${cur}${item.label}]] `);
            setCaretMode("closed");
          }}
          footer={{
            label: "Browse all…",
            icon: <SearchIcon />,
            onAction: () => {
              setCaretStatus("Opened Browse all…");
              setCaretMode("closed");
            },
          }}
        />
      )}
    </ShowcaseCard>
  );
}
