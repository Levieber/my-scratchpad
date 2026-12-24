import { kindNeedsTag, REFERENCE_TAG } from "@/modules/notes/domain/reference";
import { parseCondition } from "@/modules/properties/domain/properties";
import { tagPatterns, tokens } from "@/modules/search/domain/query";
import { t } from "@/shared/ui/helpers/lang";

export type OperatorChip = {
  /** The token in the search box, which removing the chip takes out. */
  token: string;
  label: string;
  excluded: boolean;
  /** For `in:`, the page's id or title, so the chip can show its title. */
  page?: string;
};

const tagLabel = (patterns: string[]) =>
  patterns
    .map((p) => (p.endsWith("*") ? t.query.any(p.slice(0, -1).replace(/:$/, "")) : `#${p}`))
    .join(t.query.or);

/**
 * A chip for each operator in `q` that the Filters and Tags rows can't already show pressed: a
 * page, a tag prefix, either tag, a property compared, where it was written from, and what is
 * excluded. So a typed query reads like a clicked one, and each part comes out with one press.
 */
export function operatorChips(q: string): OperatorChip[] {
  const chips: OperatorChip[] = [];
  for (const token of tokens(q)) {
    const lower = token.toLowerCase();
    // One chip for a token typed twice: removing it takes out both.
    if (chips.some((c) => c.token.toLowerCase() === lower)) continue;
    const add = (label: string, excluded: boolean) => {
      if (label) chips.push({ token, label, excluded });
    };
    if (lower.startsWith("in:")) {
      const page = token.slice(3).replace(/"/g, "");
      if (page) chips.push({ token, label: t.query.in(page), excluded: false, page });
    } else if (token.startsWith("#")) {
      // One plain tag is the Tags row's to show.
      const patterns = tagPatterns(token);
      if (/[|*]/.test(token) || patterns.some(parseCondition)) add(tagLabel(patterns), false);
    } else if (token.startsWith("-#")) add(tagLabel(tagPatterns(token.slice(1))), true);
    else if (/^-?kind:/.test(lower)) {
      // Retired: read as the tag, as the search reads it.
      const excluded = lower.startsWith("-");
      const needsTag = kindNeedsTag(lower.slice(excluded ? 6 : 5), excluded);
      if (needsTag !== null) add(`#${REFERENCE_TAG}`, !needsTag);
    } else if (lower.startsWith("-author:") && lower.length > 8)
      add(t.query.by(lower.slice(8)), true);
    else {
      // Where from: no row shows these, so the one kept is a chip too.
      const from = /^(-?)(client|caller|model):(.+)$/.exec(lower);
      if (from) add(t.query.via(from[3]!), from[1] === "-");
    }
  }
  return chips;
}
