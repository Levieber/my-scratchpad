import {
  BookOpenIcon,
  BotIcon,
  FileTextIcon,
  HomeIcon,
  LayoutGridIcon,
  Link2Icon,
  NotebookPenIcon,
  PlusIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactNode } from "react";

import { SPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";

import type { FullNote, OpenTab, ShellRoute } from "./state";
import { SAVED_VIEWS } from "./state";

export type PaletteItem = {
  id: string;
  group: "Open tabs" | "Notes" | "Notebooks" | "Views" | "Pages" | "Actions";
  label: string;
  meta?: string | undefined;
  icon: ReactNode;
  run: () => void;
};

const APP_PAGES: { id: string; label: string; route: ShellRoute; Icon: typeof HomeIcon }[] = [
  { id: "pg-desk", label: "Desk (Home)", route: { page: "desk" }, Icon: HomeIcon },
  { id: "pg-jot", label: "Quick jot", route: { page: "jot" }, Icon: NotebookPenIcon },
  { id: "pg-act", label: "Activity logbook", route: { page: "activity" }, Icon: BotIcon },
  { id: "pg-shared", label: "Shared links", route: { page: "shared" }, Icon: Link2Icon },
  { id: "pg-trash", label: "Trash", route: { page: "trash" }, Icon: Trash2Icon },
  {
    id: "pg-cust",
    label: "Customize Desk",
    route: { page: "customize" },
    Icon: SlidersHorizontalIcon,
  },
];

export function buildPaletteItems(opts: {
  query: string;
  workspaceId: string;
  notes: readonly FullNote[];
  tabs: readonly OpenTab[];
  activeNote: FullNote | null;
  onNavigate: (next: ShellRoute) => void;
  onOpenNote: (id: string, keep?: boolean) => void;
  onNewTempNote: () => void;
  onSaveTempNote: (id: string) => void;
  onDiscardTempNote: (id: string) => void;
  onOpenQuickJot: () => void;
  onToggleShare: (id: string) => void;
}): PaletteItem[] {
  const { query, workspaceId, notes, tabs, activeNote, onNavigate, onOpenNote } = opts;
  const commandOnly = query.trimStart().startsWith(">");
  const needle = (commandOnly ? query.trimStart().slice(1) : query).trim().toLowerCase();

  const actions: PaletteItem[] = [
    {
      id: "act-temp",
      group: "Actions",
      label: "New temporary scratch note",
      meta: "Opens in tab · save or discard",
      icon: <PlusIcon className="size-3.5" />,
      run: opts.onNewTempNote,
    },
    {
      id: "act-jot",
      group: "Actions",
      label: "Open Quick jot drawer",
      meta: "Jot, append #log, or record expense",
      icon: <NotebookPenIcon className="size-3.5" />,
      run: opts.onOpenQuickJot,
    },
  ];
  if (activeNote?.temporary) {
    actions.push(
      {
        id: "act-save-temp",
        group: "Actions",
        label: `Save “${activeNote.title || "Untitled scratch"}”`,
        meta: `Save to ${activeNote.space}`,
        icon: <FileTextIcon className="size-3.5" />,
        run: () => opts.onSaveTempNote(activeNote.id),
      },
      {
        id: "act-discard-temp",
        group: "Actions",
        label: "Discard active temporary note",
        icon: <Trash2Icon className="size-3.5" />,
        run: () => opts.onDiscardTempNote(activeNote.id),
      },
    );
  } else if (activeNote) {
    actions.push({
      id: "act-share",
      group: "Actions",
      label: `Toggle share link for “${activeNote.title}”`,
      icon: <Link2Icon className="size-3.5" />,
      run: () => opts.onToggleShare(activeNote.id),
    });
  }

  const list: PaletteItem[] = [];
  if (!commandOnly) {
    for (const tab of tabs) {
      const n = notes.find((x) => x.id === tab.id);
      if (n) {
        list.push({
          id: `tab-${tab.id}`,
          group: "Open tabs",
          label: n.title || (tab.temporary ? "Untitled scratch" : "Untitled note"),
          meta: tab.temporary ? "Temp tab" : n.space,
          icon: <FileTextIcon className="size-3.5 text-primary" />,
          run: () => onOpenNote(n.id, false),
        });
      }
    }
    for (const s of SPACES.filter((x) => x.workspaceId === workspaceId)) {
      list.push({
        id: `nb-${s.id}`,
        group: "Notebooks",
        label: s.title,
        meta: s.kindLabel,
        icon: <BookOpenIcon className="size-3.5" />,
        run: () =>
          onNavigate({
            page: "views",
            layout: s.title === "Money" ? "dashboard" : "pages",
            space: s.title,
            title: s.title,
          }),
      });
    }
    for (const n of notes.filter((x) => !x.temporary)) {
      list.push({
        id: `note-${n.id}`,
        group: "Notes",
        label: n.title || "Untitled note",
        meta: `${n.space} · ${n.updated}`,
        icon: <FileTextIcon className="size-3.5" />,
        run: () => onOpenNote(n.id, false),
      });
    }
    for (const v of SAVED_VIEWS) {
      list.push({
        id: `view-${v.layout}`,
        group: "Views",
        label: v.label,
        meta: v.layout,
        icon: <LayoutGridIcon className="size-3.5" />,
        run: () => onNavigate({ page: "views", layout: v.layout, title: v.label }),
      });
    }
    for (const { id, label, route, Icon } of APP_PAGES) {
      list.push({
        id,
        group: "Pages",
        label,
        icon: <Icon className="size-3.5" />,
        run: () => onNavigate(route),
      });
    }
  }

  const pool = commandOnly ? actions : [...list, ...actions];
  const matched = needle
    ? pool.filter(
        (i) =>
          i.label.toLowerCase().includes(needle) ||
          (i.meta?.toLowerCase().includes(needle) ?? false),
      )
    : pool.slice(0, 14);

  if (needle && !commandOnly) {
    matched.push({
      id: "fallback-search",
      group: "Actions",
      label: `Search all notes for “${query.trim()}”`,
      meta: "Opens filter bar",
      icon: <SearchIcon className="size-3.5" />,
      run: () =>
        onNavigate({ page: "views", layout: "list", query: query.trim(), title: "Search" }),
    });
  }
  return matched;
}
