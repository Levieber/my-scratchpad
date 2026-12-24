import type { ComponentProps } from "react";

import { Dialog, DialogContent } from "@/shared/ui/components/overlays/dialog";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * A modal sheet sliding in from the right, over the page: focus stays inside it, Escape or a tap
 * outside closes it, and focus goes back to what opened it. Full width on a phone.
 */
export function Drawer(props: ComponentProps<typeof Dialog>) {
  return <Dialog {...props} />;
}

export function DrawerContent({ className, ...props }: ComponentProps<typeof DialogContent>) {
  return (
    <DialogContent
      data-slot="pad-drawer"
      className={cn(
        "top-0 right-0 left-auto flex h-dvh w-[min(26rem,100vw)] max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 ring-0 data-open:zoom-in-100 data-open:slide-in-from-right",
        className,
      )}
      {...props}
    />
  );
}
