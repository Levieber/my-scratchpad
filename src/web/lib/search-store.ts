// The search query in force (`q`), its debounced value for list fetches and URL updates (`asked`),
// the Space it keeps to, and the pagination limit. Plain class so `popstate` and view navigation can update `q` and
// `asked` synchronously (cancelling any pending debounce) without a React render gap.
const PAGE = 50;
const DEBOUNCE_MS = 200;

export type SearchState = {
  /** What the search box holds. */
  q: string;
  /** `q` once typing pauses (or immediately on view/popstate navigation). */
  asked: string;
  limit: number;
  /** How far the list was read with every Space shown: where the Spaces to choose from come from. */
  reached: number;
  /** The Space the notes keep to (a Space note's id), `none` for those in none; null for all. */
  space: string | null;
};

export class SearchStore {
  private state: SearchState;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private debounceMs: number;
  private listeners = new Set<() => void>();

  constructor(initialQ = "", debounceMs = DEBOUNCE_MS, space: string | null = null) {
    this.state = { q: initialQ, asked: initialQ, limit: PAGE, reached: PAGE, space };
    this.debounceMs = debounceMs;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  get = () => this.state;

  /** Live typing or incremental filter edit: updates `q` at once and `asked` once typing pauses. */
  filter = (next: string) => {
    clearTimeout(this.timer);
    this.state = { ...this.state, q: next, limit: PAGE, reached: PAGE };
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.state.asked === next) return;
      this.state = { ...this.state, asked: next };
      this.emit();
    }, this.debounceMs);
    this.emit();
  };

  /** Navigation to a view, All notes, or `popstate`: updates `q` and `asked` immediately. */
  apply = (next: string) => {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.state.q === next && this.state.asked === next && this.state.limit === PAGE) return;
    this.state = { ...this.state, q: next, asked: next, limit: PAGE, reached: PAGE };
    this.emit();
  };

  /** Keeps the notes to a Space, whichever search or view is in force; the choice it was one of stays. */
  setSpace = (space: string | null) => {
    if (this.state.space === space) return;
    this.state = { ...this.state, space, limit: PAGE };
    this.emit();
  };

  /** Loads one more page from the current limit. */
  loadMore = () => {
    const { space, reached } = this.state;
    const limit = this.state.limit + PAGE;
    this.state = { ...this.state, limit, reached: space ? reached : Math.max(reached, limit) };
    this.emit();
  };

  private emit() {
    this.listeners.forEach((fn) => fn());
  }
}
