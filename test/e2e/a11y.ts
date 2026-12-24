// Accessibility checks run in the real browser: ui-sdk's `checkPattern` (the roles, names, states
// and keys of a WAI-ARIA pattern), contrast, and accessible names. They read the page as it is
// drawn, whatever library drew it.
import type { Pattern } from "@ui-sdk/core/testing";
import type { Page } from "playwright-core";

const CHECKER = "/__pattern-checker.js";

let checker: Promise<string> | undefined;
/** `@ui-sdk/core/testing` bundled for the browser, once per process. */
const bundle = () =>
  (checker ??= (async () => {
    const build = await Bun.build({
      entrypoints: [Bun.resolveSync("@ui-sdk/core/testing", import.meta.dir)],
      target: "browser",
      define: { "process.env.NODE_ENV": '"development"' },
    });
    if (!build.success) throw new AggregateError(build.logs, "the pattern checker didn't build");
    return build.outputs[0]!.text();
  })());

const routed = new WeakSet<Page>();

/**
 * The problems `checkPattern` finds with the `pattern` at `selector` (the first match), one per
 * line, without the ids React makes up; empty when it holds. The checker is served from the app's own origin, so its
 * Content-Security-Policy allows it. It presses keys, so a menu check activates an item.
 */
export async function patternProblems(
  page: Page,
  selector: string,
  pattern: Pattern,
): Promise<string[]> {
  // A popup takes focus a frame after it opens (Base UI's floating-ui): wait for the opening to
  // finish, so what is checked is the popup as a person meets it. If focus never arrives, the
  // checker says so.
  if (pattern === "menu" || pattern === "dialog" || pattern === "alertdialog")
    await page
      .waitForFunction(
        (root) => !!document.querySelector(root)?.contains(document.activeElement),
        selector,
        {
          timeout: 2_000,
        },
      )
      .catch(() => undefined);
  if (!routed.has(page)) {
    routed.add(page);
    const body = await bundle();
    await page.route(`**${CHECKER}`, (r) => r.fulfill({ body, contentType: "text/javascript" }));
  }
  const result = await page.evaluate(
    async ([path, root, name]) => {
      const { checkPattern } = (await import(path!)) as {
        checkPattern: (e: Element, p: string) => Promise<void>;
      };
      const element = document.querySelector(root!);
      if (!element) return `- nothing matches ${root}`;
      try {
        await checkPattern(element, name!);
        return "";
      } catch (e) {
        return String(e instanceof Error ? e.message : e);
      }
    },
    [CHECKER, selector, pattern],
  );
  return result
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).replaceAll(/#[\w-]+/g, ""));
}

export type Contrast = "text" | "edges" | "states" | "rings";

/**
 * What on the page falls short of WCAG's contrast, as readable lines; empty when it all holds:
 * text at least 4.5:1 against what is behind it, and at least 3:1 for a control's edges (when its
 * fill doesn't set it apart already), the fill or edge that shows a state (pressed, checked,
 * selected, current), and the focus ring. Disabled controls are exempt, as WCAG has them.
 */
export const contrastProblems = (page: Page, kind: Contrast) =>
  page.evaluate((what) => {
    // Fast-forward finite CSS transitions/animations straight to their settled end state instead of
    // waiting out every control's transition duration in wall-clock time; infinite animations can't
    // finish and are skipped.
    const settle = (scope: Document | Element) => {
      for (const animation of scope.getAnimations()) {
        const end = animation.effect?.getComputedTiming().endTime;
        if (typeof end === "number" && Number.isFinite(end)) {
          try {
            animation.finish();
          } catch {
            // Not finishable (e.g. idle or canceled between query and finish).
          }
        }
      }
    };
    settle(document);
    type RGBA = [number, number, number, number];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const rgbaCache = new Map<string, RGBA>();
    // Any CSS color (oklch, color-mix, …) as sRGB, as the browser paints it.
    // Returns a copy because callers mutate the alpha channel (`color[3] *= opacity(el)`).
    const rgba = (color: string): RGBA => {
      const cached = rgbaCache.get(color);
      if (cached) return [...cached];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "transparent";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const parsed: RGBA = [r!, g!, b!, a! / 255];
      rgbaCache.set(color, parsed);
      return [...parsed];
    };
    const over = (top: RGBA, bottom: RGBA): RGBA => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i]! * a + bottom[i]! * (1 - a)).concat(1) as RGBA;
    };
    const luminance = ([r, g, b]: RGBA) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const ratio = (a: RGBA, b: RGBA) => {
      const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    /** What is painted behind `el`'s content: its own and its ancestors' fills, top to bottom. */
    const behind = (el: Element | null): RGBA => {
      const fills: RGBA[] = [];
      for (let n = el; n; n = n.parentElement) {
        const fill = rgba(getComputedStyle(n).backgroundColor);
        if (fill[3] > 0) fills.push(fill);
        if (fill[3] >= 1) break;
      }
      return fills.reduceRight<RGBA>((under, fill) => over(fill, under), [255, 255, 255, 1]);
    };
    const opacity = (el: Element) => {
      let o = 1;
      for (let n: Element | null = el; n; n = n.parentElement)
        o *= parseFloat(getComputedStyle(n).opacity);
      return o;
    };
    const shown = (el: Element) => {
      const box = el.getBoundingClientRect();
      return (
        box.width > 1 &&
        box.height > 1 &&
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        !el.closest("[aria-hidden=true], [inert]")
      );
    };
    const disabled = (el: Element) =>
      el.matches(":disabled, [aria-disabled=true], [data-disabled]") ||
      !!el.closest("[aria-disabled=true], [data-disabled], fieldset:disabled");
    const describe = (el: Element) => {
      const name =
        el.getAttribute("aria-label") ??
        (el as HTMLElement).innerText?.trim().split("\n")[0]?.slice(0, 30) ??
        "";
      return `${el.tagName.toLowerCase()}${el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : ""} "${name}"`;
    };
    const fixed = (n: number) => n.toFixed(2);
    const CONTROLS =
      "button, input:not([type=hidden]), textarea, select, [role=checkbox], [role=radio], [role=switch], [role=tab], [role=combobox], [role=button]";
    const found = new Set<string>();
    // The colors a box-shadow (Tailwind's ring) draws with, those that spread.
    const shadowColors = (shadow: string) =>
      shadow === "none"
        ? []
        : shadow
            .split(/,(?![^(]*\))/)
            .map((s) => s.trim())
            .filter((s) => /\s(-?[\d.]+px)\s*(inset)?$/.test(s) && !/\s0px$/.test(s))
            .map((s) => s.replace(/(\s+-?[\d.]+px)+(\s+inset)?$/, "").replace(/^inset\s+/, ""));

    if (what === "text") {
      for (const el of document.querySelectorAll("body *")) {
        const own = [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim(),
        );
        const field = el.matches("input:not([type=checkbox], [type=radio]), textarea");
        if (!(own || (field && (el as HTMLInputElement).value))) continue;
        if (!shown(el) || disabled(el)) continue;
        const style = getComputedStyle(el);
        const color = rgba(style.color);
        color[3] *= opacity(el);
        const bg = behind(el);
        const r = ratio(over(color, bg), bg);
        if (r < 4.5) found.add(`text ${describe(el)} is ${fixed(r)}:1 (${style.color})`);
      }
    }

    if (what === "edges") {
      for (const el of document.querySelectorAll(CONTROLS)) {
        if (!shown(el) || disabled(el)) continue;
        const style = getComputedStyle(el);
        if (parseFloat(style.borderTopWidth) === 0) continue;
        const edge = rgba(style.borderTopColor);
        if (edge[3] === 0) continue;
        const around = behind(el.parentElement);
        const fill = behind(el);
        // A fill that stands apart draws the control's shape; the edge then needn't.
        if (ratio(fill, around) >= 3) continue;
        const r = ratio(over(edge, around), around);
        if (r < 3) found.add(`edge of ${describe(el)} is ${fixed(r)}:1 (${style.borderTopColor})`);
      }
    }

    if (what === "states") {
      // What shows the state is what differs from an item that isn't in it (a sibling of the same
      // role, in the same group): a fill, an edge, or a ring inside. It stands 3:1 from what is
      // around it.
      const ON =
        "[aria-pressed=true], [role=radio][aria-checked=true], [role=checkbox][aria-checked=true], [role=switch][aria-checked=true], [role=tab][aria-selected=true], [aria-current]:not([aria-current=false])";
      // A line drawn by a pseudo-element (a tab's underline) counts as a ring: a color laid on what
      // is around.
      const lines = (el: Element) =>
        (["::before", "::after"] as const).flatMap((pseudo) => {
          const style = getComputedStyle(el, pseudo);
          return style.content !== "none" &&
            Number(style.opacity) > 0 &&
            parseFloat(style.width) > 0 &&
            parseFloat(style.height) > 0 &&
            rgba(style.backgroundColor)[3] > 0
            ? [style.backgroundColor]
            : [];
        });
      const marks = (el: Element) => {
        const style = getComputedStyle(el);
        return {
          fill: style.backgroundColor,
          edge: parseFloat(style.borderTopWidth) > 0 ? style.borderTopColor : "none",
          rings: [...shadowColors(style.boxShadow), ...lines(el)],
        };
      };
      // What draws the state may be the element or the part around it: a row that is the one open
      // (shared/ui/components/content/row.tsx), a saved view's chip around its button.
      const shows = (on: Element, off: Element | undefined) => {
        const around = behind(on.parentElement);
        const now = marks(on);
        const was = off ? marks(off) : { fill: "", edge: "", rings: [] as string[] };
        const seen: number[] = [];
        if (now.fill !== was.fill) seen.push(ratio(behind(on), around));
        if (now.edge !== "none" && now.edge !== was.edge)
          seen.push(ratio(over(rgba(now.edge), around), around));
        if (now.rings.join() !== was.rings.join())
          for (const c of now.rings) seen.push(ratio(over(rgba(c), around), around));
        return Math.max(0, ...seen);
      };
      for (const target of document.querySelectorAll(ON)) {
        if (!shown(target) || disabled(target)) continue;
        const role = target.getAttribute("role");
        const group =
          target.closest("[role=group], [role=radiogroup], [role=tablist], fieldset, ul, ol") ??
          target.parentElement;
        const off = [...(group?.querySelectorAll(target.tagName) ?? [])].find(
          (s) => s !== target && s.getAttribute("role") === role && !s.matches(ON) && shown(s),
        );
        const row = target.matches("[aria-current]") ? target.closest("[data-current]") : null;
        const r = row
          ? shows(row, off?.closest("li, [role=row]") ?? undefined)
          : Math.max(
              shows(target, off),
              target.parentElement
                ? shows(target.parentElement, off?.parentElement ?? undefined)
                : 0,
            );
        if (r < 3) found.add(`state of ${describe(target)} is ${fixed(r)}:1`);
      }
    }

    if (what === "rings") {
      // One of each look: a list's hundred rows draw one ring.
      const looks = new Set<string>();
      for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
        if (!shown(el) || disabled(el) || el.tabIndex < 0) continue;
        const look = `${el.tagName}|${el.getAttribute("role")}|${el.className}`;
        if (looks.has(look)) continue;
        looks.add(look);
        el.focus({ preventScroll: true });
        if (document.activeElement !== el || !el.matches(":focus-visible")) continue;
        // Flush styles so any :focus-visible CSS transition is created before fast-forwarding it.
        getComputedStyle(el).getPropertyValue("box-shadow");
        settle(el);
        const around = behind(el.parentElement);
        const colors = [
          ...shadowColors(getComputedStyle(el).boxShadow),
          ...shadowColors(getComputedStyle(el, "::after").boxShadow),
        ];
        const outline = getComputedStyle(el);
        if (outline.outlineStyle !== "none" && parseFloat(outline.outlineWidth) > 0)
          colors.push(outline.outlineColor);
        const best = Math.max(0, ...colors.map((c) => ratio(over(rgba(c), around), around)));
        if (best < 3) found.add(`focus ring of ${describe(el)} is ${fixed(best)}:1`);
      }
      (document.activeElement as HTMLElement | null)?.blur();
    }
    return [...found];
  }, kind);

// What a person or an agent operates, and what groups them: a control's name has to tell it apart
// from the others in its row, or in its region when it isn't in a row.
const CONTROL_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "slider",
  "spinbutton",
]);
const ROWS = new Set(["listitem", "row", "article", "treeitem"]);
const REGIONS = new Set([
  "region",
  "navigation",
  "main",
  "complementary",
  "banner",
  "contentinfo",
  "dialog",
  "alertdialog",
  "menu",
  "form",
  "search",
  "RootWebArea",
]);

type AXNode = {
  nodeId: string;
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  parentId?: string;
};

/**
 * Controls named the same as another in their row (or their region, outside a row), read from
 * Chrome's accessibility tree, as a screen reader gets them; empty when each can be told apart.
 */
export async function sameNames(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: AXNode[] };
    const byId = new Map(nodes.map((n) => [n.nodeId, n]));
    const groups = new Map<string, { label: string; names: string[] }>();
    for (const node of nodes) {
      const role = node.role?.value ?? "";
      if (node.ignored || !CONTROL_ROLES.has(role)) continue;
      let at = node.parentId ? byId.get(node.parentId) : undefined;
      while (at && !(ROWS.has(at.role?.value ?? "") || REGIONS.has(at.role?.value ?? "")))
        at = at.parentId ? byId.get(at.parentId) : undefined;
      const key = at?.nodeId ?? "page";
      const label = at ? `${at.role?.value} "${at.name?.value ?? ""}"` : "the page";
      const group = groups.get(key) ?? { label, names: [] };
      group.names.push(`${role} "${node.name?.value ?? ""}"`);
      groups.set(key, group);
    }
    const found: string[] = [];
    for (const { label, names } of groups.values())
      for (const name of new Set(names)) {
        const count = names.filter((n) => n === name).length;
        if (count > 1) found.push(`${label} has ${count} × ${name}`);
      }
    return found;
  } finally {
    await cdp.detach();
  }
}
