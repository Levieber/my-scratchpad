import type { ComponentProps } from "react";

import { Toaster as BaseToaster } from "@/shared/ui/primitives/sonner";

/** The toast host, themed with the app. */
export function Toaster(props: ComponentProps<typeof BaseToaster>) {
  return <BaseToaster {...props} />;
}
