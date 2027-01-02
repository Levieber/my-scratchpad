import type {
  DeskWidgetConfig,
  NotebookDisplayOpts,
} from "@/app/ui/components/dev/prototypes/reimagined-data";
import { DESK_PRESETS } from "@/app/ui/components/dev/prototypes/reimagined-data";

export { FULL_NOTES, type FullNote, INITIAL_SLIPS, type StickySlip } from "./full-notes-data";

export type ViewLayout = "list" | "grid" | "masonry" | "table" | "board" | "sections" | "pages";

export type ShellRoute =
  | { page: "desk" }
  | { page: "views"; layout: ViewLayout; space?: string | undefined; title?: string | undefined }
  | { page: "editor"; noteId: string }
  | { page: "pad" }
  | { page: "finances" }
  | { page: "activity" }
  | { page: "customize" };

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

export const SAVED_VIEWS: { label: string; layout: ViewLayout; count: number }[] = [
  { label: "All notes", layout: "list", count: 8 },
  { label: "Moodboard (Masonry)", layout: "masonry", count: 8 },
  { label: "Index cards", layout: "grid", count: 8 },
  { label: "Money ledger", layout: "table", count: 8 },
  { label: "Release board", layout: "board", count: 8 },
  { label: "By status (Sections)", layout: "sections", count: 8 },
  { label: "Page tree", layout: "pages", count: 8 },
];
