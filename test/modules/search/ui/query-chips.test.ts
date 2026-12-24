import { describe, expect, test } from "bun:test";

import { operatorChips } from "@/modules/search/ui/helpers/query-chips";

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

  // Kinds are retired, but old views and note bodies still say `kind:`: it reads as the tag,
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

describe("operatorChips, where from", () => {
  test("a client, a caller and a model, kept or excluded, are removable chips", () => {
    expect(operatorChips("client:mcp -caller:claude-code client: model:gpt-5.5")).toEqual([
      { token: "client:mcp", label: "via mcp", excluded: false },
      { token: "-caller:claude-code", label: "via claude-code", excluded: true },
      { token: "model:gpt-5.5", label: "via gpt-5.5", excluded: false },
    ]);
  });
});

describe("operatorChips, property conditions", () => {
  test("an abs comparison is a removable chip", () => {
    expect(operatorChips("#abs(amount)>=100 -#abs(amount)=20")).toEqual([
      { token: "#abs(amount)>=100", label: "#abs(amount)>=100", excluded: false },
      { token: "-#abs(amount)=20", label: "#abs(amount)=20", excluded: true },
    ]);
  });

  test("a comparison or range is a chip; one half typed isn't", () => {
    expect(operatorChips("#due<today #date:this-week -#amount>=0 #pages<")).toEqual([
      { token: "#due<today", label: "#due<today", excluded: false },
      { token: "#date:this-week", label: "#date:this-week", excluded: false },
      { token: "-#amount>=0", label: "#amount>=0", excluded: true },
    ]);
  });
});
