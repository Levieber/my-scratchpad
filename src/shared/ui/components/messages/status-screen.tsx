import type { ReactNode } from "react";

import { useTitle } from "@/shared/ui/hooks/title.hook";

/**
 * The art beside a status screen: sheets of a notebook fanned out over the accent, with a large
 * word on the top one. Drawn from the palette's own tokens, so it follows the theme.
 */
function StatusArt({ glyph }: { glyph: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 320"
      preserveAspectRatio="xMidYMid meet"
      className="max-h-full w-full max-w-3xl"
    >
      <circle cx="320" cy="70" r="46" className="fill-primary/15" />
      <circle cx="70" cy="260" r="30" className="fill-primary/25" />
      <g className="fill-muted stroke-border" strokeWidth="2" transform="rotate(-12 200 160)">
        <rect x="80" y="50" width="220" height="230" rx="14" />
      </g>
      <g className="fill-popover stroke-border" strokeWidth="2" transform="rotate(7 200 160)">
        <rect x="100" y="40" width="220" height="230" rx="14" />
        <g className="stroke-border" strokeWidth="3" strokeLinecap="round">
          <path d="M128 200h120M128 224h160M128 248h90" />
        </g>
      </g>
      <text
        x="210"
        y="158"
        textAnchor="middle"
        className="fill-primary text-5xl font-bold"
        transform="rotate(7 210 158)"
      >
        {glyph}
      </text>
    </svg>
  );
}

/** The size of a status screen's buttons: a comfortable target, larger on a large screen. */
export const STATUS_BUTTON = "h-10 px-4 text-base 2xl:h-14 2xl:px-8 2xl:text-xl";

/**
 * A whole screen that tells the person something has gone wrong and offers a way on: its words and
 * actions on one side and art on the other, above them on a phone. It needs nothing from the
 * server, so it stands on its own signed out or offline. It scrolls on its own, for a short screen.
 */
export function StatusScreen({
  slot,
  title,
  body,
  glyph,
  actions,
}: {
  /** Its `data-slot`, `pad-*`. */
  slot: string;
  title: string;
  body: string;
  /** The word on the art's top sheet. */
  glyph: string;
  actions: ReactNode;
}) {
  useTitle(title);
  return (
    <div
      data-slot={slot}
      className="h-dvh overflow-y-auto pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <div className="flex min-h-full flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div
          data-slot="pad-status-art"
          className="flex h-44 items-center justify-center bg-accent p-4 wide:h-60 lg:order-2 lg:h-auto lg:border-l lg:border-border lg:p-10"
        >
          <StatusArt glyph={glyph} />
        </div>
        <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center wide:p-12 lg:p-16">
          <div className="flex max-w-md flex-col gap-3 2xl:max-w-xl 2xl:gap-4">
            <h1 className="text-3xl font-bold text-balance wide:text-4xl lg:text-5xl 2xl:text-6xl">
              {title}
            </h1>
            <output className="text-base text-pretty text-muted-foreground 2xl:text-xl">
              {body}
            </output>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 2xl:gap-3">
            {actions}
          </div>
        </main>
      </div>
    </div>
  );
}
