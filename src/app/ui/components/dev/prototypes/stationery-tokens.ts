export type CoverTone = "terracotta" | "sage" | "amber" | "slate";
export type PaperStyle = "lined" | "grid" | "ledger" | "blank";

export const MAX_PINS = 8;

export const COVER_SPINE: Record<CoverTone, string> = {
  terracotta: "border-l-primary",
  sage: "border-l-success",
  amber: "border-l-warning",
  slate: "border-l-muted-foreground",
};

export const COVER_BAND: Record<CoverTone, string> = {
  terracotta: "bg-primary/14 border-primary/35 text-accent-foreground",
  sage: "bg-success/12 border-success/35 text-success",
  amber: "bg-warning/14 border-warning/35 text-warning",
  slate: "bg-muted border-border text-muted-foreground",
};

export const STICKY_TINT: Record<CoverTone, string> = {
  terracotta: "bg-accent/55 border-primary/30",
  sage: "bg-success/8 border-success/30",
  amber: "bg-warning/10 border-warning/30",
  slate: "bg-muted/70 border-border",
};

export const COVER_LABELS: Record<CoverTone, string> = {
  terracotta: "Terracotta",
  sage: "Sage",
  amber: "Amber",
  slate: "Graphite",
};

export const PAPER_LABELS: Record<PaperStyle, string> = {
  lined: "Lined",
  grid: "Grid",
  ledger: "Ledger",
  blank: "Blank",
};
