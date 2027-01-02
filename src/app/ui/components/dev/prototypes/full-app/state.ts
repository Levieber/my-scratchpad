import type {
  DeskWidgetConfig,
  NotebookDisplayOpts,
} from "@/app/ui/components/dev/prototypes/reimagined-data";
import { DESK_PRESETS } from "@/app/ui/components/dev/prototypes/reimagined-data";

export { FULL_NOTES, type FullNote, INITIAL_SLIPS, type StickySlip } from "./full-notes-data";

export type ViewLayout = "list" | "grid" | "masonry" | "table" | "board" | "sections" | "pages";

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
  | { page: "pad" }
  | { page: "finances"; filter?: "all" | "pending" | undefined }
  | { page: "activity"; actor?: "everyone" | "agents" | undefined }
  | { page: "trash" }
  | { page: "customize" };

export type TrashEntry = {
  id: string;
  kind: "note" | "sheet";
  title: string;
  space?: string | undefined;
  deletedAt: string;
};

export type EditorPaper = "plain" | "lined" | "grid" | "ledger";
export type EditorWidth = "prose" | "reading" | "wide";
export type EditorFont = "sans" | "serif" | "mono";
export type EditorMode = "read" | "write" | "split";
export type RailPolicy = "always" | "auto-focus";

export type AppCustomization = {
  railPolicy: RailPolicy;
  railShowPad: boolean;
  railShowViews: boolean;
  railShowNotebooks: boolean;
  homeWidgets: DeskWidgetConfig[];
  notebookDisplay: NotebookDisplayOpts;
  stickiesMode: "slips" | "strip";
  editorPaper: EditorPaper;
  editorWidth: EditorWidth;
  editorFont: EditorFont;
  editorMode: EditorMode;
  editorShowTags: boolean;
  editorShowProps: boolean;
  editorShowLinks: boolean;
};

export const INITIAL_CUSTOMIZATION: AppCustomization = {
  railPolicy: "always",
  railShowPad: true,
  railShowViews: true,
  railShowNotebooks: true,
  homeWidgets: DESK_PRESETS.balanced.widgets,
  notebookDisplay: DESK_PRESETS.balanced.notebooks,
  stickiesMode: "slips",
  editorPaper: "plain",
  editorWidth: "prose",
  editorFont: "sans",
  editorMode: "split",
  editorShowTags: true,
  editorShowProps: true,
  editorShowLinks: true,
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
