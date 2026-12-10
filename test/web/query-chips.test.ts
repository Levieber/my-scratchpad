import { describe, expect, test } from "bun:test";

import { operatorChips } from "@/web/lib/query-chips";

describe("operatorChips", () => {
  test("one chip per operator the filter and tag chips can't show", () => {
    expect(
      operatorChips('seo #launch kind:note #status:* -#log -kind:reference in:"Home renovation"'),
    ).toEqual([
      { token: "kind:note", label: "#reference", excluded: true },
      { token: "#status:*", label: "any status", excluded: false },
      { token: "-#log", label: "#log", excluded: true },
      { token: "-kind:reference", label: "#reference", excluded: true },
      {
        token: 'in:"Home renovation"',
        label: "in Home renovation",
        excluded: false,
        page: "Home renovation",
      },
    ]);
  });

  // Kinds are retired (#25), but old views and note bodies still say `kind:`: it reads as the tag,
  // and with no Kind filter left to show it, a chip does.
  test("a retired kind shows as the tag it reads as; a kind that never was, as nothing", () => {
    expect(operatorChips("kind:Reference -kind:note kind:recipe")).toEqual([
      { token: "kind:Reference", label: "#reference", excluded: false },
      { token: "-kind:note", label: "#reference", excluded: false },
    ]);
  });

  test("a token typed twice is one chip", () => {
    expect(operatorChips("-#log seo -#LOG").map((c) => c.token)).toEqual(["-#log"]);
  });

  test("either tag, an excluded author, and nothing for half-typed operators", () => {
    expect(operatorChips("#a|#b -author:human -# in: #")).toEqual([
      { token: "#a|#b", label: "#a or #b", excluded: false },
      { token: "-author:human", label: "by human", excluded: true },
    ]);
  });
});
