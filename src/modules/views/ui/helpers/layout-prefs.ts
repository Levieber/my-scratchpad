// The layouts this device keeps: the one it shows a search in when no view chose one, and, for
// each saved view, the one this device shows it in instead of the view's own. Per device,
// like the editor's mode; storage failing (private mode) means the defaults.
import { DEFAULT_LAYOUT, isLayout, isObject, type Layout } from "@/modules/views/domain/layouts";
import { Store } from "@/shared/ui/helpers/store";

const KEY = "pad-layout";
const VIEWS_KEY = "pad-view-layouts";

const stored = (): Layout => {
  try {
    const v = localStorage.getItem(KEY);
    return isLayout(v) ? v : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
};

/** By view id, what this device kept; a layout this app no longer knows is forgotten. */
export function readViewLayouts(text: string | null): Record<string, Layout> {
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    if (!isObject(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, Layout] => isLayout(entry[1])),
    );
  } catch {
    return {};
  }
}

const storedViews = () => {
  try {
    return readViewLayouts(localStorage.getItem(VIEWS_KEY));
  } catch {
    return {};
  }
};

const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

export const preferredLayout = new Store<Layout>(stored());
preferredLayout.subscribe(() => save(KEY, preferredLayout.get()));

export const viewLayouts = new Store<Record<string, Layout>>(storedViews());
viewLayouts.subscribe(() => save(VIEWS_KEY, JSON.stringify(viewLayouts.get())));

/** This device shows view `id` in `layout`; null (or the view's own) goes back to the view's. */
export function keepViewLayout(id: string, layout: Layout | null) {
  const { [id]: _, ...rest } = viewLayouts.get();
  viewLayouts.set(layout ? { ...rest, [id]: layout } : rest);
}

/**
 * The layout a search is shown in before shownLayout reads it: one the address or a pick named
 * for this search, else this device's for its view, else the view's own; null leaves it to the
 * device's preference.
 */
export function chosenLayout({
  picked,
  view,
  mine,
}: {
  picked: string | null;
  view: { layout: string | null } | undefined;
  mine: Layout | undefined;
}): string | null {
  return picked ?? mine ?? view?.layout ?? null;
}
