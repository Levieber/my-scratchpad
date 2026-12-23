"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { t } from "@/web/lib/lang";

const Toaster = ({ ...props }: ToasterProps) => {
  // The system theme unless the app passes the one chosen on this device (app.tsx, lib/theme.ts).
  return (
    <Sonner
      theme="system"
      className="toaster group"
      containerAriaLabel={t.shell.notifications}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          // Room for a short failure and its request's id on one line; a phone's is its screen's.
          "--width": "26rem",
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel: t.shell.closeToast,
        classNames: {
          toast: "cn-toast",
          // The words stay in the text color; the icon of its own shape carries the kind.
          success: "[&_[data-icon]]:text-success",
          warning: "[&_[data-icon]]:text-warning",
          error: "[&_[data-icon]]:text-destructive",
          // Undo and the like: the toast's one action, in the primary color. Sonner's own colors
          // for it lose to the base layer's transparent buttons, which left it white on white.
          actionButton: "bg-primary! font-medium text-primary-foreground!",
          // Sonner draws it at 20 px, and its toast's sub-pixel layout takes a hair off 24: a target
          // is 24 at least (.agents/skills/design/SKILL.md).
          closeButton: "size-6.5!",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
