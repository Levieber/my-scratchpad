import type { TableColumn } from "@/modules/views/domain/layouts";
import { t } from "@/shared/ui/helpers/lang";

/** What a table's fixed column is called, in its header and where a view picks its columns. */
export const TABLE_LABELS: Record<TableColumn, string> = {
  title: t.common.title,
  tags: t.common.tags,
  author: t.notes.author,
  progress: t.notes.progress,
  updated: t.notes.updated,
};
