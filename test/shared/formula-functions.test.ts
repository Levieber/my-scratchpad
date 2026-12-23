import { expect, test } from "bun:test";

import { parseFormula } from "@/shared/formula";
import { FUNCTION_DOCS } from "@/shared/formula-functions";

test.each(Object.entries(FUNCTION_DOCS))(
  "%s: its example is a formula using it, and each form names it",
  (name, { forms, example }) => {
    expect(() => parseFormula(example)).not.toThrow();
    for (const text of [example, ...forms]) expect(text).toContain(`${name}(`);
  },
);
