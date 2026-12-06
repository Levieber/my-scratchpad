import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { Hint } from "@/web/components/shell/hint";
import { Button } from "@/web/components/ui/button";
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
        active && "border-primary bg-accent",
      )}
    >
      <Hint label={v.query}>
        <Button
          variant="ghost"
          size="xs"
          className={cn(
            "rounded-full font-normal text-muted-foreground hover:bg-transparent",
            active && "text-foreground",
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
