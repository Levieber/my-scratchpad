import { describe, expect, test } from "bun:test";

import {
  hasToken,
  operatorValue,
  parseQuery,
  removeToken,
  setOperator,
  toggleToken,
  tokens,
} from "@/shared/query";

describe("parseQuery", () => {
  test("splits kind and tag operators from the search words", () => {
    expect(parseQuery("kind:reference #Launch seo  #checklist tips")).toEqual({
      text: "seo tips",
      kind: "reference",
      tags: ["launch", "checklist"],
    });
  });

  test("plain words only", () => {
    expect(parseQuery("  rotate keys ")).toEqual({ text: "rotate keys", tags: [] });
  });

  test("ignores operators that are still being typed", () => {
    expect(parseQuery("# kind: seo")).toEqual({ text: "seo", tags: [] });
  });

  test("the last kind wins and is lowercased", () => {
    expect(parseQuery("KIND:note kind:Reference").kind).toBe("reference");
  });
});

describe("author operator", () => {
  test("parses author next to the other operators", () => {
    expect(parseQuery("Author:Agent #log kind:note seo")).toEqual({
      text: "seo",
      kind: "note",
      author: "agent",
      tags: ["log"],
    });
    expect(parseQuery("author:").author).toBeUndefined();
  });

  test("setOperator replaces the earlier value and clears on empty", () => {
    expect(setOperator("seo author:human", "author", "agent")).toBe("seo author:agent");
    expect(setOperator("seo #web kind:reference", "kind", "")).toBe("seo #web");
    expect(setOperator("", "kind", "reference")).toBe("kind:reference");
  });

  test("operatorValue reads it back, or empty", () => {
    expect(operatorValue("author:Agent", "author")).toBe("agent");
    expect(operatorValue("seo", "kind")).toBe("");
  });
});

describe("toggleToken", () => {
  test("adds a token that is missing, keeping the rest", () => {
    expect(toggleToken("seo", "#web")).toBe("seo #web");
    expect(toggleToken("", "#web")).toBe("#web");
  });

  test("removes a token that is present, ignoring case", () => {
    expect(toggleToken("#Web seo #a11y", "#web")).toBe("seo #a11y");
  });

  test("hasToken matches whole tokens only", () => {
    expect(hasToken("#webdev", "#web")).toBe(false);
    expect(hasToken("x #WEB", "#web")).toBe(true);
  });
});

describe("operators for views (#24)", () => {
  test("in: takes a page id or title, quoted when it has spaces", () => {
    expect(parseQuery("in:abc123 seo")).toEqual({ text: "seo", in: "abc123", tags: [] });
    expect(parseQuery('in:"Home renovation" #todo')).toEqual({
      text: "",
      in: "Home renovation",
      tags: ["todo"],
    });
    expect(parseQuery("In:Home").in).toBe("Home");
  });

  test("#prefix:* matches any value of a prefix, kept apart from plain tags", () => {
    expect(parseQuery("#Status:* #launch")).toEqual({
      text: "",
      tags: ["launch"],
      anyTags: [["status:*"]],
    });
  });

  test("#a|#b matches either, and may mix in a prefix", () => {
    expect(parseQuery("#launch|#Home")).toEqual({
      text: "",
      tags: [],
      anyTags: [["launch", "home"]],
    });
    expect(parseQuery("#status:*|#urgent").anyTags).toEqual([["status:*", "urgent"]]);
    // Each group must match: two groups are AND-ed.
    expect(parseQuery("#a|#b #c|#d").anyTags).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  test("a leading - excludes a tag, a kind or an author", () => {
    expect(parseQuery("-#log -kind:Reference -author:human seo")).toEqual({
      text: "seo",
      tags: [],
      notTags: ["log"],
      notKinds: ["reference"],
      notAuthors: ["human"],
    });
    expect(parseQuery("-#a|#b -#status:*").notTags).toEqual(["a", "b", "status:*"]);
  });

  test("half-typed operators are neither filters nor search words", () => {
    expect(parseQuery("- -# in: #| -kind: seo")).toEqual({ text: "seo", tags: [] });
    // A group being typed already narrows, but isn't the plain tag a chip toggles.
    expect(parseQuery("#a|")).toEqual({ text: "", tags: [], anyTags: [["a"]] });
  });

  test("a word with a dash is still a word", () => {
    expect(parseQuery("e-mail -word").text).toBe("e-mail -word");
  });

  test("tokens keep a quoted value whole", () => {
    expect(tokens('a in:"Two words" b')).toEqual(["a", 'in:"Two words"', "b"]);
    // An open quote holds the rest only while a title is typed after in:.
    expect(tokens('in:"open ended')).toEqual(['in:"open ended']);
    expect(tokens('27" monitor #buy -#done')).toEqual(['27"', "monitor", "#buy", "-#done"]);
    expect(parseQuery('27" monitor #buy').tags).toEqual(["buy"]);
  });

  test("removeToken drops one operator and keeps the rest", () => {
    expect(removeToken('seo in:"Two words" -#log', 'in:"Two words"')).toBe("seo -#log");
    expect(removeToken("#Status:* seo", "#status:*")).toBe("seo");
  });

  test("setOperator leaves an exclusion alone", () => {
    expect(setOperator("-kind:reference", "kind", "note")).toBe("-kind:reference kind:note");
  });
});
