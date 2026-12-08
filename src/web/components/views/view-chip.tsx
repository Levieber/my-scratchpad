import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { ViewMenu } from "@/web/components/views/view-menu";
import { useSearch } from "@/web/hooks/search.hook";
import { useActiveView } from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";

/**
 * A saved view: its layout's icon, pressed while its search is in force, and its menu (rename,
 * layout, delete).
 */
export function ViewChip({ view: v }: { view: View }) {
  const { filter } = useSearch();
  const active = useActiveView()?.id === v.id;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border",
        active && "border-foreground bg-foreground",
      )}
    >
      <Hint label={v.query}>
        <Button
          variant="ghost"
          size="xs"
          className={cn(
            "rounded-full font-normal text-muted-foreground hover:bg-transparent",
            active && "text-background hover:text-background",
          )}
          aria-pressed={active}
          onClick={() => filter(active ? "" : v.query)}
        >
          <LayoutIcon layout={v.layout} />
          {v.name}
        </Button>
      </Hint>
      <ViewMenu view={v} active={active} />
    </span>
  );
}
