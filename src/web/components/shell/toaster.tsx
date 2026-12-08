import type { ComponentProps } from "react";

import { Toaster as BaseToaster } from "@/web/components/ui/sonner";

/** The toast host, themed with the app. */
export function Toaster(props: ComponentProps<typeof BaseToaster>) {
  return <BaseToaster {...props} />;
}
