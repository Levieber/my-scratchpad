import type { ReactNode } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Hint } from "@/shared/ui/components/overlays/hint";
import {
  Menu,
  MenuContent,
  MenuItem,
  MoreActionsTrigger,
} from "@/shared/ui/components/overlays/menu";
import { ariaKeysOf } from "@/shared/ui/helpers/keys";

/** An action in a page's header: a button on a wide screen, a menu item on a phone. */
export type PageAction = {
  value: string;
  label: string;
  /** What a primary one's button shows of `label` (still its name) on a phone, so the title fits. */
  short?: string;
  icon?: ReactNode;
  /** Its icon needs no words (Refresh): alone on a phone, it is a button rather than a menu of one. */
  plainIcon?: boolean;
  /** The screen's one main action: a `default` button, kept out of the phone's menu. */
  primary?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** Waiting on the server: its button spins (a phone's menu item is disabled). */
  pending?: boolean;
  /** Its shortcut, as `Hint` writes it (`"Ctrl+Alt+N"`), shown on hover and said to a reader. */
  keys?: string;
};

/**
 * What a page's header offers. Below `wide`, every action but the primary one folds into one "More
 * actions" menu, which a 320 px row has room for; a lone `plainIcon` one is its own button.
 */
export function PageActions({
  actions,
  onAction,
}: {
  actions: PageAction[];
  onAction: ((value: string) => void) | undefined;
}) {
  const primary = actions.filter((a) => a.primary);
  const rest = actions.filter((a) => !a.primary);
  const alone = rest.length === 1 && rest[0]!.plainIcon ? rest[0] : undefined;
  const button = (a: PageAction) => {
    const whole = (
      <>
        {a.icon}
        {a.label}
      </>
    );
    const b = (
      <Button
        key={a.value}
        variant={a.primary ? "default" : "outline"}
        destructive={a.destructive}
        disabled={a.disabled}
        pending={a.pending}
        aria-label={a.short && a.label}
        aria-keyshortcuts={a.keys && ariaKeysOf(a.keys)}
        onClick={() => onAction?.(a.value)}
      >
        {a.short ? <span className="contents max-wide:hidden">{whole}</span> : whole}
        {a.short && <span className="wide:hidden">{a.short}</span>}
      </Button>
    );
    return a.keys ? (
      <Hint key={a.value} label={a.label} keys={a.keys}>
        {b}
      </Hint>
    ) : (
      b
    );
  };

  return (
    <>
      {rest.length > 0 && (
        <div className="flex flex-none items-center gap-1 max-wide:hidden">{rest.map(button)}</div>
      )}
      {primary.map(button)}
      {alone && (
        <IconButton
          label={alone.label}
          className="wide:hidden"
          disabled={alone.disabled}
          pending={alone.pending}
          onClick={() => onAction?.(alone.value)}
        >
          {alone.icon}
        </IconButton>
      )}
      {rest.length > 0 && !alone && (
        <Menu onAction={onAction}>
          <MoreActionsTrigger className="wide:hidden" />
          <MenuContent align="end" className="w-auto min-w-48">
            {rest.map(({ value, label, icon, destructive, disabled, pending }) => (
              <MenuItem
                key={value}
                value={value}
                destructive={destructive}
                disabled={disabled || pending}
              >
                {icon}
                {label}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </>
  );
}
