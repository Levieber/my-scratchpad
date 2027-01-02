export type DeskWidgetId =
  | "pad"
  | "activity"
  | "finances"
  | "notebooks"
  | "desk"
  | "views"
  | "recent";

export type DeskWidgetConfig = {
  id: DeskWidgetId;
  label: string;
  enabled: boolean;
};

export type NotebookDisplayOpts = {
  coverStyle: "spine" | "band";
  showMetric: boolean;
  showChecklist: boolean;
  showAgent: boolean;
  showPaper: boolean;
};

type DeskPresetName = "balanced" | "power-user" | "minimal";

export const DESK_PRESETS: Record<
  DeskPresetName,
  {
    widgets: DeskWidgetConfig[];
    notebooks: NotebookDisplayOpts;
  }
> = {
  balanced: {
    widgets: [
      { id: "activity", label: "Agent & human activity", enabled: true },
      { id: "notebooks", label: "Notebook shelf", enabled: true },
      { id: "desk", label: "Sticky slips", enabled: true },
      { id: "pad", label: "Quick jot bar", enabled: true },
      { id: "finances", label: "Finances snapshot", enabled: true },
      { id: "views", label: "Saved views", enabled: true },
      { id: "recent", label: "Recent notes", enabled: true },
    ],
    notebooks: {
      coverStyle: "spine",
      showMetric: true,
      showChecklist: true,
      showAgent: true,
      showPaper: true,
    },
  },
  "power-user": {
    widgets: [
      { id: "pad", label: "Quick jot bar", enabled: true },
      { id: "finances", label: "Finances snapshot", enabled: true },
      { id: "activity", label: "Agent & human activity", enabled: true },
      { id: "notebooks", label: "Notebook shelf", enabled: true },
      { id: "desk", label: "Sticky slips", enabled: true },
      { id: "views", label: "Saved views", enabled: true },
      { id: "recent", label: "Recent notes", enabled: false },
    ],
    notebooks: {
      coverStyle: "spine",
      showMetric: true,
      showChecklist: true,
      showAgent: true,
      showPaper: false,
    },
  },
  minimal: {
    widgets: [
      { id: "notebooks", label: "Notebook shelf", enabled: true },
      { id: "desk", label: "Sticky slips", enabled: true },
      { id: "pad", label: "Quick jot bar", enabled: false },
      { id: "activity", label: "Agent & human activity", enabled: false },
      { id: "finances", label: "Finances snapshot", enabled: false },
      { id: "views", label: "Saved views", enabled: false },
      { id: "recent", label: "Recent notes", enabled: true },
    ],
    notebooks: {
      coverStyle: "band",
      showMetric: false,
      showChecklist: true,
      showAgent: false,
      showPaper: true,
    },
  },
};
