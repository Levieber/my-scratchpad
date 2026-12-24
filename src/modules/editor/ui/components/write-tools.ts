import {
  BoldIcon,
  HeadingIcon,
  LinkIcon,
  ListIcon,
  ListTodoIcon,
  type LucideIcon,
} from "lucide-react";

import {
  indent,
  link,
  setLines,
  type TextSel,
  unindent,
  wrap,
} from "@/modules/editor/ui/helpers/text-edit";
import { t } from "@/shared/ui/helpers/lang";

export type TextEdit = (sel: TextSel) => TextSel | null;

export const WRITE_TOOLS: { label: string; keys?: string; icon: LucideIcon; edit: TextEdit }[] = [
  { label: t.write.bold, keys: "Mod+B", icon: BoldIcon, edit: (s) => wrap(s, "**") },
  { label: t.write.heading, icon: HeadingIcon, edit: (s) => setLines(s, "heading") },
  { label: t.write.bulletedList, icon: ListIcon, edit: (s) => setLines(s, "bullet") },
  { label: t.groups.checklist, icon: ListTodoIcon, edit: (s) => setLines(s, "task") },
  { label: t.common.link, keys: "Mod+K", icon: LinkIcon, edit: link },
];

/** Null when there was no indent to take, so the note isn't marked as edited. */
export function outdent(sel: TextSel): TextSel | null {
  const next = unindent(sel);
  return next.value === sel.value ? null : next;
}

// Ctrl/⌘ + a key, in the body only. K here is an external link; elsewhere it stays the search (shortcuts.hook.ts).
export const WRITE_KEYS: Record<string, TextEdit> = {
  b: (s) => wrap(s, "**"),
  i: (s) => wrap(s, "_"),
  k: link,
  "]": indent,
  "[": outdent,
};
