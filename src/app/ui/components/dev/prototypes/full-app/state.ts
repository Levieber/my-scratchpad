import type {
  DeskWidgetConfig,
  NotebookDisplayOpts,
} from "@/app/ui/components/dev/prototypes/reimagined-data";
import { DESK_PRESETS } from "@/app/ui/components/dev/prototypes/reimagined-data";

export { FULL_NOTES, type FullNote, INITIAL_SLIPS, type StickySlip } from "./full-notes-data";

export type ViewLayout =
  | "dashboard"
  | "pages"
  | "list"
  | "grid"
  | "masonry"
  | "table"
  | "board"
  | "sections";

export type OpenTab = {
  id: string;
  preview: boolean;
  temporary?: boolean | undefined;
};

export type ShellRoute =
  | { page: "desk" }
  | {
      page: "views";
      layout: ViewLayout;
      space?: string | undefined;
      query?: string | undefined;
      title?: string | undefined;
    }
  | { page: "editor"; noteId: string }
  | { page: "jot" }
  | { page: "activity"; actor?: "everyone" | "agents" | undefined }
  | { page: "shared" }
  | { page: "trash" }
  | { page: "customize" };

export type TrashEntry = {
  id: string;
  kind: "note" | "sheet";
  title: string;
  space?: string | undefined;
  deletedAt: string;
};

export type AppCustomization = {
  homeWidgets: DeskWidgetConfig[];
  notebookDisplay: NotebookDisplayOpts;
  stickiesMode: "slips" | "strip";
};

export const INITIAL_CUSTOMIZATION: AppCustomization = {
  homeWidgets: DESK_PRESETS.balanced.widgets.map((w) =>
    w.id === "pad" ? { ...w, label: "Quick jot bar" } : w,
  ),
  notebookDisplay: DESK_PRESETS.balanced.notebooks,
  stickiesMode: "slips",
};

export const SAVED_VIEWS: { label: string; layout: ViewLayout }[] = [
  { label: "All notes", layout: "list" },
  { label: "Moodboard", layout: "masonry" },
  { label: "Index cards", layout: "grid" },
  { label: "Ledger table", layout: "table" },
  { label: "Release board", layout: "board" },
  { label: "By status", layout: "sections" },
  { label: "Page tree", layout: "pages" },
];

export const NOTE_TEMPLATES: { id: string; title: string; space: string; body: string }[] = [
  {
    id: "tpl-meeting",
    title: "Meeting notes",
    space: "Autumn Release",
    body: "## Agenda\n\n- [ ] Review open questions\n- [ ] Assign owners\n\n## Decisions\n\n",
  },
  {
    id: "tpl-log",
    title: "Daily log entry",
    space: "Autumn Release",
    body: "## Today\n\n- \n\n## Next\n\n- [ ] ",
  },
  {
    id: "tpl-trip",
    title: "Packing & errands",
    space: "Household",
    body: "## Checklist\n\n- [ ] Passport / ID\n- [ ] Chargers\n- [ ] Snacks\n",
  },
];
