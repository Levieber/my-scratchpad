import { expect } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { COMPONENT_NAMES, parseComponentBlock } from "@/modules/blocks/domain/components";
import { parseToml } from "@/modules/blocks/domain/toml";

const safeText = fc.stringMatching(/^[a-zA-Z0-9 #:/_.-]{1,40}$/).filter((s) => s.trim().length > 0);
const tomlQuote = (s: string) => JSON.stringify(s);

law("parseToml is total and flags unquoted # values", {
  statement:
    "parseToml never throws for any string, and flags unquoted # after = when parsing fails",
  authority: "src/modules/blocks/domain/toml.ts contract",
  limits:
    "Tests arbitrary strings plus constructed unquoted-# lines; does not test every TOML 1.0 grammar edge",
  inputs: fc.string({ maxLength: 200 }),
  states: ["ok", "syntax-error", "unquoted-hash"] as const,
  constructed: [
    { name: "valid table", enters: ["ok"], input: 'label = "Open"\nquery = "#todo"' },
    { name: "unclosed string", enters: ["syntax-error"], input: 'label = "oops' },
    { name: "unquoted hash", enters: ["unquoted-hash"], input: 'label = "Open"\nquery = #todo' },
  ],
  check(input, reach) {
    const res = parseToml(input);
    if (res.ok) {
      expect(typeof res.value).toBe("object");
      expect(res.value).not.toBeNull();
      reach("ok");
    } else {
      expect(res.error.message.length).toBeGreaterThan(0);
      if (res.error.unquotedHash) reach("unquoted-hash");
      else reach("syntax-error");
    }
  },
});

law("parseComponentBlock is total and respects unknown/newer fence fallback", {
  statement:
    "parseComponentBlock never throws; unknown component names and newer/malformed versions always return unknown",
  authority: "src/modules/blocks/domain/components.ts",
  limits:
    "Random lang/meta/code triples plus constructed valid, invalid, unknown and newer-version blocks",
  inputs: fc.record({
    lang: fc.oneof(
      fc.constantFrom(...COMPONENT_NAMES),
      fc.constantFrom("pad-unknown", "toml", "ts", ""),
      fc.string({ maxLength: 20 }),
    ),
    meta: fc.oneof(
      fc.constant(undefined),
      fc.constantFrom("", "v1", "v2", "v3", "v99", "beta"),
      fc.string({ maxLength: 10 }),
    ),
    code: fc.string({ maxLength: 120 }),
  }),
  states: ["unknown-name", "newer-version", "valid-stat", "valid-view-v2", "error"] as const,
  constructed: [
    {
      name: "unknown component name",
      enters: ["unknown-name"],
      input: { lang: "pad-pie", meta: undefined, code: 'query = "#x"' },
    },
    {
      name: "newer version of known component",
      enters: ["newer-version"],
      input: { lang: "pad-view", meta: "v9", code: 'query = "#x"' },
    },
    {
      name: "valid pad-stat",
      enters: ["valid-stat"],
      input: { lang: "pad-stat", meta: undefined, code: 'label = "Todo"\nquery = "#todo"' },
    },
    {
      name: "valid pad-view v2",
      enters: ["valid-view-v2"],
      input: { lang: "pad-view", meta: "v2", code: 'query = "#todo"' },
    },
    {
      name: "parse error on known component",
      enters: ["error"],
      input: { lang: "pad-stat", meta: undefined, code: "query = #todo" },
    },
  ],
  check({ lang, meta, code }, reach) {
    const result = parseComponentBlock(lang, meta, code);
    const known = (COMPONENT_NAMES as readonly string[]).includes(lang);
    if (!known) {
      expect(result).toEqual({ status: "unknown" });
      reach("unknown-name");
      return;
    }
    if (result.status === "unknown") {
      reach("newer-version");
    } else if (result.status === "ok") {
      if (result.component.type === "pad-stat") reach("valid-stat");
      if (result.component.type === "pad-view" && result.component.version === 2)
        reach("valid-view-v2");
    } else {
      reach("error");
    }
  },
});

law("pad-stat round-trips quoted label and query through TOML", {
  statement:
    "Any non-blank label and query formatted as quoted TOML strings parse back identically",
  authority: "src/modules/blocks/domain/components.ts",
  limits: "ASCII strings without control characters",
  inputs: fc.record({ label: safeText, query: safeText }),
  check({ label, query }) {
    const code = `label = ${tomlQuote(label)}\nquery = ${tomlQuote(query)}`;
    const result = parseComponentBlock("pad-stat", undefined, code);
    expect(result).toEqual({
      status: "ok",
      component: {
        type: "pad-stat",
        version: 1,
        data: { label: label.trim(), query: query.trim() },
      },
    });
  },
});
