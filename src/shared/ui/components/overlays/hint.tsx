import type { ComponentProps, ReactElement } from "react";

import { keysOf } from "@/shared/ui/helpers/keys";
import { Kbd, KbdGroup } from "@/shared/ui/primitives/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider as BaseTooltipProvider,
  TooltipTrigger,
} from "@/shared/ui/primitives/tooltip";

export { Kbd };

export function TooltipProvider(props: ComponentProps<typeof BaseTooltipProvider>) {
  return <BaseTooltipProvider {...props} />;
}

/**
 * A short explanation on hover and on keyboard focus, in place of `title`, which touch and
 * keyboard users never see. `children` is the control itself; a disabled control gets no pointer
 * events, so its hint (why it is disabled) sits on a wrapper around it. `keys` is the control's
 * shortcut (`"Mod+B"`, shared/ui/helpers/keys.ts), shown as keys after the label. `when` is asked of the control
 * each time, and the hint keeps quiet unless it holds.
 */
export function Hint({
  label,
  keys,
  disabled = false,
  side,
  when,
  children,
}: {
  label: string;
  keys?: string | undefined;
  disabled?: boolean;
  side?: ComponentProps<typeof TooltipContent>["side"];
  when?: (control: Element) => boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip
      onOpenChange={(open, { trigger, cancel }) => {
        if (open && when && trigger && !when(trigger)) cancel();
      }}
    >
      {disabled ? (
        <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      ) : (
        <TooltipTrigger render={children} />
      )}
      <TooltipContent side={side}>
        {label}
        {keys && (
          <KbdGroup>
            {keysOf(keys).map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </KbdGroup>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
