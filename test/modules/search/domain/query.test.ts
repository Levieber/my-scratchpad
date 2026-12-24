import { describe, expect, test } from "bun:test";

import {
  hasToken,
  operatorValue,
  parseQuery,
  removeToken,
  setOperator,
  timeZoneFor,
  toggleToken,
  tokens,
} from "@/modules/search/domain/query";

describe("parseQuery", () => {
  test("splits tag operators from the search words", () => {
    expect(parseQuery("#Launch seo  #checklist tips")).toEqual({
      text: "seo tips",
      tags: ["launch", "checklist"],
    });
  });

  test("plain words only", () => {
    expect(parseQuery("  rotate keys ")).toEqual({ text: "rotate keys", tags: [] });
  });

  test("ignores operators that are still being typed", () => {
    expect(parseQuery("# kind: seo")).toEqual({ text: "seo", tags: [] });
  });
});

// Kinds were retired: a reference is a note tagged `reference`. A `kind:` already written
// (a saved view, a pad-view block in a note, a link) still finds what it found, as that tag.
describe("kind:, read as the reference tag", () => {
  test("kind:reference needs the tag, kind:note leaves it out", () => {
    expect(parseQuery("KIND:Reference seo")).toEqual({ text: "seo", tags: ["reference"] });
    expect(parseQuery("kind:note seo")).toEqual({ text: "seo", tags: [], notTags: ["reference"] });
  });

  test("an exclusion turns it round", () => {
    expect(parseQuery("-kind:reference")).toEqual({ text: "", tags: [], notTags: ["reference"] });
    expect(parseQuery("-kind:note")).toEqual({ text: "", tags: ["reference"] });
  });

  test("a kind that never was is dropped, not searched for", () => {
    expect(parseQuery("kind:recipe seo")).toEqual({ text: "seo", tags: [] });
    expect(parseQuery("-kind:recipe seo")).toEqual({ text: "seo", tags: [] });
  });

  test("next to the tag itself, it adds nothing twice", () => {
    expect(parseQuery("#reference kind:reference").tags).toEqual(["reference"]);
  });
});

describe("client, caller and model operators", () => {
  test("parse as author does, and exclude with a leading -", () => {
    expect(parseQuery("client:MCP caller:claude-code -client:pwa -caller:cron seo")).toEqual({
      text: "seo",
      client: "mcp",
      caller: "claude-code",
      tags: [],
      notClients: ["pwa"],
      notCallers: ["cron"],
    });
    expect(parseQuery("model:OpenAI/GPT-5.5 -model:claude-opus-5-5")).toEqual({
      text: "",
      model: "openai/gpt-5.5",
      tags: [],
      notModels: ["claude-opus-5-5"],
    });
    expect(parseQuery("client: caller: -client: -caller: model: -model:")).toEqual({
      text: "",
      tags: [],
    });
  });
});

describe("author operator", () => {
  test("parses author next to the other operators", () => {
    expect(parseQuery("Author:Agent #log seo")).toEqual({
      text: "seo",
      author: "agent",
      tags: ["log"],
    });
    expect(parseQuery("author:").author).toBeUndefined();
  });

  test("setOperator replaces the earlier value and clears on empty", () => {
    expect(setOperator("seo author:human", "author", "agent")).toBe("seo author:agent");
    expect(setOperator("seo #web author:human", "author", "")).toBe("seo #web");
    expect(setOperator("", "author", "agent")).toBe("author:agent");
  });

  test("operatorValue reads it back, or empty", () => {
    expect(operatorValue("author:Agent", "author")).toBe("agent");
    expect(operatorValue("seo", "author")).toBe("");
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

describe("operators for views", () => {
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

  test("a leading - excludes a tag or an author", () => {
    expect(parseQuery("-#log -author:human seo")).toEqual({
      text: "seo",
      tags: [],
      notTags: ["log"],
      notAuthors: ["human"],
    });
    expect(parseQuery("-#a|#b -#status:*").notTags).toEqual(["a", "b", "status:*"]);
  });

  test("an abs comparison is a condition, alone, negated or in a group", () => {
    expect(parseQuery("#abs(amount)>=100")).toEqual({
      text: "",
      tags: [],
      anyTags: [["abs(amount)>=100"]],
    });
    expect(parseQuery("-#abs(amount)=20").notTags).toEqual(["abs(amount)=20"]);
    expect(parseQuery("#abs(amount)>=100|#urgent").anyTags).toEqual([
      ["abs(amount)>=100", "urgent"],
    ]);
    // Half typed, it is neither a filter nor a tag.
    expect(parseQuery("#abs(amount)>=")).toEqual({ text: "", tags: [] });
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
    expect(setOperator("-author:human", "author", "agent")).toBe("-author:human author:agent");
  });
});

describe("timeZoneFor", () => {
  test("is the zone given, only for a search that reads the day", () => {
    expect(timeZoneFor("#due<today", "Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(timeZoneFor("#due<2026-01-01", "Asia/Tokyo")).toBeUndefined();
  });
});

describe("property conditions", () => {
  test("are searched as patterns, never as the plain tag a chip toggles", () => {
    expect(parseQuery("#Due<today -#amount>=0 #date:this-week")).toEqual({
      text: "",
      tags: [],
      anyTags: [["due<today"], ["date:this-week"]],
      notTags: ["amount>=0"],
    });
  });

  test("one still being typed is ignored", () => {
    expect(parseQuery("#due< -#n>= seo")).toEqual({ text: "seo", tags: [] });
  });

  test("an unreadable operand leaves a plain tag", () => {
    expect(parseQuery("#a<b")).toEqual({ text: "", tags: ["a<b"] });
  });
});
