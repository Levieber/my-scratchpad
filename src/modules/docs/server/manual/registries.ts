// What the pages show straight from the code, in each language: components, search operators,
// special tags and formula functions. A page names one with `<<component:pad-view>>` (render.ts).
import {
  COMPONENT_DOCS,
  COMPONENT_RULES,
  type ComponentDoc,
} from "@/modules/blocks/domain/components";
import type { FunctionName } from "@/modules/formulas/domain/formula";
import { FUNCTION_DOCS } from "@/modules/formulas/domain/formula-functions";
import { SPECIAL_TAGS, type SpecialTag } from "@/modules/properties/domain/special-tags";
import { SEARCH_OPERATORS } from "@/modules/search/domain/search-operators";
import type { Lang } from "@/shared/i18n";

import * as ptBR from "./pt-BR/registries";

const LABELS = {
  en: {
    fields: "Fields",
    examples: "Examples",
    required: "required",
    optional: "optional",
    default: "default",
    sample: "Sample notes",
    example: "Example",
    inRow: "It can also be an item of a `pad-row`.",
  },
  "pt-BR": {
    fields: "Campos",
    examples: "Exemplos",
    required: "obrigatório",
    optional: "opcional",
    default: "padrão",
    sample: "Notas de exemplo",
    example: "Exemplo",
    inRow: "Também pode ser um item de um `pad-row`.",
  },
} satisfies Record<Lang, unknown>;

const bullets = (lines: readonly string[]) => lines.map((line) => `- ${line}`).join("\n");

/** A component's words in `lang`: the registry's own in English. */
const wordsOf = (doc: ComponentDoc, lang: Lang) =>
  lang === "en"
    ? {
        summary: doc.summary,
        fields: Object.fromEntries(doc.fields.map((f) => [f.name, f.description])),
        examples: doc.examples.map((e) => e.title),
      }
    : ptBR.COMPONENTS[doc.name];

const docOf = (name: string) => COMPONENT_DOCS.find((doc) => doc.name === name);

export const componentSummary = (name: string, lang: Lang) => {
  const doc = docOf(name);
  return doc && wordsOf(doc, lang).summary;
};

/** A component's fields and examples. Each example is shown as source, never as a live block. */
export const componentReference = (name: string, lang: Lang) => {
  const doc = docOf(name);
  if (!doc) return undefined;
  const label = LABELS[lang];
  const words = wordsOf(doc, lang);
  const fields = doc.fields.map((f) => {
    const need = f.required ? label.required : label.optional;
    const fallback = f.default === undefined ? "" : `, ${label.default} \`${f.default}\``;
    const values = f.values ? ` (${f.values.map((v) => `\`${v}\``).join(", ")})` : "";
    return `\`${f.name}\` (${f.type}, ${need}${fallback})${values}: ${words.fields[f.name]}`;
  });
  const examples = doc.examples.map((example, i) => {
    const sample = example.sample_data
      ?.map((n) => `"${n.title}" (${n.tags.map((tag) => `\`#${tag}\``).join(" ")})`)
      .join("; ");
    return [
      `### ${words.examples[i]}`,
      `\`\`\`\`markdown\n${example.block}\n\`\`\`\``,
      ...(sample ? [`${label.sample}: ${sample}.`] : []),
    ].join("\n\n");
  });
  return [
    ...(doc.nestable ? [label.inRow] : []),
    `## ${label.fields}`,
    bullets(fields),
    `## ${label.examples}`,
    ...examples,
  ].join("\n\n");
};

export const componentList = (lang: Lang) =>
  bullets(COMPONENT_DOCS.map((doc) => `\`${doc.name}\`: ${wordsOf(doc, lang).summary}`));

export const componentRules = (lang: Lang) => bullets(lang === "en" ? COMPONENT_RULES : ptBR.RULES);

export const operatorList = (lang: Lang) =>
  bullets(
    SEARCH_OPERATORS.map(
      ({ example, meaning }) =>
        `\`${example}\`: ${lang === "en" ? meaning : ptBR.OPERATORS[example]}`,
    ),
  );

export const tagList = (lang: Lang) => {
  const words = lang === "en" ? SPECIAL_TAGS : ptBR.TAGS;
  return bullets(
    (Object.keys(SPECIAL_TAGS) as SpecialTag[]).map((tag) => `\`${tag}\`: ${words[tag]}`),
  );
};

export const functionList = (lang: Lang) =>
  bullets(
    (Object.keys(FUNCTION_DOCS) as FunctionName[]).map((name) => {
      const { forms, meaning, example } = FUNCTION_DOCS[name];
      const shown = forms.map((form) => `\`${form}\``).join(", ");
      const words = lang === "en" ? meaning : ptBR.FUNCTIONS[name];
      return `${shown}: ${words}. ${LABELS[lang].example}: \`${example}\``;
    }),
  );
