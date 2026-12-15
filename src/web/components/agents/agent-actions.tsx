import { CheckIcon, Undo2Icon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/web/components/shell/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/web/components/shell/context-menu";
import { MenuItem } from "@/web/components/shell/menu";
import { QuietButton } from "@/web/components/shell/quiet";

/** Reviewing, at the level of a session or of a change: one look for both. */
export function ReviewButton({ children, ...props }: ComponentProps<typeof QuietButton>) {
  return (
    <QuietButton {...props}>
      <CheckIcon />
      {children}
    </QuietButton>
  );
}

/** Undoing, at the level of a session or of a change: one look for both. */
export function RevertButton({ children, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button variant="ghost" size="xs" destructive className="text-destructive" {...props}>
      <Undo2Icon />
      {children}
    </Button>
  );
}

/**
 * A session's or a change's two actions on a right-click, beside its buttons: an action that
 * doesn't apply (already reviewed, deleted for good) is left out.
 */
export function AgentContextMenu({
  review,
  revert,
  disabled,
  render,
  children,
}: {
  review: { label: string; run: () => void } | null;
  revert: { label: string; run: () => void } | null;
  disabled: boolean;
  render: ComponentProps<typeof ContextMenuTrigger>["render"];
  children: ReactNode;
}) {
  if (!review && !revert)
    return <ContextMenuTrigger render={render}>{children}</ContextMenuTrigger>;
  return (
    <ContextMenu onAction={(value) => (value === "review" ? review?.run() : revert?.run())}>
      <ContextMenuTrigger render={render}>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-auto min-w-44">
        {review && (
          <MenuItem value="review" disabled={disabled}>
            <CheckIcon />
            {review.label}
          </MenuItem>
        )}
        {revert && (
          <MenuItem value="revert" destructive disabled={disabled}>
            <Undo2Icon />
            {revert.label}
          </MenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
