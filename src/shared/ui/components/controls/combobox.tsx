import {
  type ComponentProps,
  createContext,
  type FocusEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/shared/ui/primitives/autocomplete";

export type ComboboxReason = "item-press" | "input" | "dismiss" | "blur";

type ComboboxCtx = {
  onInputFocus: () => void;
  onFocusLeave: (e: FocusEvent) => void;
  onContentPointerDown: () => void;
  setInputEl: (el: HTMLInputElement | null) => void;
  setContentEl: (el: HTMLDivElement | null) => void;
};

const ComboboxContext = createContext<ComboboxCtx | null>(null);

function mergeRefs<T>(
  internal: ((el: T | null) => void) | undefined,
  external: Ref<T> | undefined,
) {
  return (el: T | null) => {
    internal?.(el);
    if (typeof external === "function") {
      const cleanup = external(el);
      return typeof cleanup === "function" ? () => (internal?.(null), cleanup()) : undefined;
    }
    if (external) external.current = el;
    return undefined;
  };
}

const mapReason = (raw: string): ComboboxReason =>
  raw === "item-press"
    ? "item-press"
    : raw === "escape-key" || raw === "outside-press" || raw === "focus-out"
      ? "dismiss"
      : "input";

export type ComboboxProps<Item> = {
  items: readonly Item[];
  itemToStringValue: (item: Item) => string;
  value?: string | undefined;
  defaultValue?: string | undefined;
  open?: boolean | undefined;
  /** Open the suggestion popup whenever the input receives focus and has matching items. */
  openOnFocus?: boolean | undefined;
  /** Escape empties the field once its list is closed, as a search does. Otherwise it keeps its text. */
  clearOnEscape?: boolean | undefined;
  onOpenChange?: ((open: boolean, reason: ComboboxReason) => void) | undefined;
  onValueChange?:
    | ((value: string, details: { reason: ComboboxReason; selectionStart: number | null }) => void)
    | undefined;
  children: ReactNode;
};

/**
 * A text input with a suggestion list (`role="combobox"`), keeping typing and Enter in the input
 * until an arrow key highlights an item. Gates popup visibility on active focus/interaction so a
 * popup never stays open across focus changes.
 */
export function Combobox<Item>({
  items,
  itemToStringValue,
  value,
  defaultValue,
  open,
  openOnFocus = false,
  clearOnEscape = false,
  onOpenChange,
  onValueChange,
  children,
}: ComboboxProps<Item>) {
  const [focused, setFocused] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const interactingRef = useRef(false);

  const onInputFocus = useCallback(() => {
    setFocused(true);
    if (!openOnFocus) return;
    setInternalOpen(true);
    onOpenChange?.(true, "input");
  }, [openOnFocus, onOpenChange]);

  const onFocusLeave = useCallback(
    (e: FocusEvent) => {
      const next = e.relatedTarget;
      const inside =
        next instanceof Node &&
        Boolean(inputRef.current?.contains(next) || contentRef.current?.contains(next));
      if (interactingRef.current || inside) return;
      setFocused(false);
      setInternalOpen(false);
      onOpenChange?.(false, "blur");
    },
    [onOpenChange],
  );

  const onContentPointerDown = useCallback(() => {
    interactingRef.current = true;
    requestAnimationFrame(() => {
      interactingRef.current = false;
    });
  }, []);

  const setInputEl = useCallback((el: HTMLInputElement | null) => {
    inputRef.current = el;
  }, []);
  const setContentEl = useCallback((el: HTMLDivElement | null) => {
    contentRef.current = el;
  }, []);

  const ctx = useMemo<ComboboxCtx>(
    () => ({ onInputFocus, onFocusLeave, onContentPointerDown, setInputEl, setContentEl }),
    [onInputFocus, onFocusLeave, onContentPointerDown, setInputEl, setContentEl],
  );

  return (
    <ComboboxContext.Provider value={ctx}>
      <Autocomplete
        mode="none"
        items={items}
        itemToStringValue={itemToStringValue}
        value={value}
        defaultValue={defaultValue}
        open={focused && (open ?? internalOpen) && items.length > 0}
        onOpenChange={(next, details) => {
          const reason = mapReason(details.reason);
          if (reason === "item-press") interactingRef.current = false;
          if (!next) setInternalOpen(false);
          else if (focused) setInternalOpen(true);
          onOpenChange?.(next, reason);
        }}
        onValueChange={(next, details) => {
          if (details.reason === "escape-key" && !clearOnEscape) {
            details.cancel();
            // The key goes on to what the field is in, such as a drawer that it closes.
            details.allowPropagation();
            // A list still waiting for its items is dismissed too.
            setInternalOpen(false);
            return;
          }
          const reason: ComboboxReason = details.reason === "item-press" ? "item-press" : "input";
          if (reason === "item-press") {
            interactingRef.current = false;
            setInternalOpen(false);
          } else {
            setFocused(true);
            // The library closes a cleared field's list only once it is drawn: one still waiting for
            // its items would open later, and stay.
            setInternalOpen(next !== "");
          }
          const target = details.event?.target;
          const selectionStart =
            target instanceof HTMLInputElement ? (target.selectionStart ?? next.length) : null;
          onValueChange?.(next, { reason, selectionStart });
        }}
      >
        {children}
      </Autocomplete>
    </ComboboxContext.Provider>
  );
}

export function ComboboxInput({
  ref,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<typeof AutocompleteInput>) {
  const ctx = useContext(ComboboxContext);
  return (
    <AutocompleteInput
      ref={mergeRefs(ctx?.setInputEl, ref)}
      data-slot="pad-combobox-input"
      onFocus={(e) => {
        ctx?.onInputFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        ctx?.onFocusLeave(e);
        onBlur?.(e);
      }}
      {...props}
    />
  );
}

export function ComboboxContent({
  ref,
  onPointerDown,
  onBlur,
  ...props
}: ComponentProps<typeof AutocompleteContent>) {
  const ctx = useContext(ComboboxContext);
  return (
    <AutocompleteContent
      ref={mergeRefs(ctx?.setContentEl, ref)}
      data-slot="pad-combobox-content"
      onPointerDown={(e) => {
        ctx?.onContentPointerDown();
        onPointerDown?.(e);
      }}
      onBlur={(e) => {
        ctx?.onFocusLeave(e);
        onBlur?.(e);
      }}
      {...props}
    />
  );
}

export const ComboboxList = (props: ComponentProps<typeof AutocompleteList>) => (
  <AutocompleteList data-slot="pad-combobox-list" {...props} />
);

export const ComboboxItem = (props: ComponentProps<typeof AutocompleteItem>) => (
  <AutocompleteItem data-slot="pad-combobox-item" {...props} />
);
