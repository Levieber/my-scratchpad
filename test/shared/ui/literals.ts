// Finds text written out in the PWA's code, which a dictionary (src/shared/i18n/) should hold:
// JSX text, and the strings that reach a person through an attribute, a property or a sentence.
import { parseSync } from "oxc-parser";

/** Attributes and object properties whose string is read by a person. */
const TEXT_PROPS = new Set([
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "alt",
  "title",
  "placeholder",
  "label",
  "description",
  "empty",
  "heading",
  "popupLabel",
  "listLabel",
  "triggerLabel",
  "confirmLabel",
  "message",
  "hint",
  // What an element holds in braces.
  "{}",
]);

/** Attributes and calls whose strings are for the browser, not the person. */
const CODE_PROPS =
  /^(className|class|.*[cC]lassName|d|viewBox|data-.*|rel|type|role|autoComplete|transform|strokeDasharray|points|sandbox|accept|style|fill|stroke|to|href|id|htmlFor|key)$/;
const CODE_CALLS = new Set([
  "cn",
  "cva",
  "querySelector",
  "querySelectorAll",
  "closest",
  "matches",
  "matchMedia",
  "getElementById",
]);

const WORD = /\p{L}{2,}/u;
/** A sentence or a capitalised word, as opposed to an id, a key or a CSS value. */
const PROSE =
  /^\s*\p{Lu}(\p{Ll}+($|[\s…:.,?!])|\s+\p{Ll})|(?<![\w[\]:/.-])\p{Ll}+ \p{Ll}+ \p{Ll}+(?![\w[\]:/-])|[\p{L}’'] \p{Ll}+[.…?!]$/u;

type Node = { type: string; start: number; [key: string]: unknown };

export type Literal = { line: number; text: string };

export function literals(path: string, source: string): Literal[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const found: Literal[] = [];
  const add = (node: Node, text: string) =>
    found.push({ line: source.slice(0, node.start).split("\n").length, text: text.trim() });

  const walk = (node: unknown, prop?: string): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, prop);
      return;
    }
    if (!node || typeof node !== "object" || !("type" in node)) return;
    const n = node as Node;
    switch (n.type) {
      case "ImportDeclaration":
      case "ExportAllDeclaration":
      case "TSLiteralType":
      case "TSTypeAliasDeclaration":
      case "TSInterfaceDeclaration":
        return;
      case "JSXText": {
        const text = n["value"] as string;
        if (WORD.test(text)) add(n, text);
        return;
      }
      case "Literal":
      case "TemplateElement": {
        const value = n.type === "Literal" ? n["value"] : (n["value"] as { cooked: string }).cooked;
        if (typeof value !== "string" || !WORD.test(value)) return;
        if (prop && CODE_PROPS.test(prop)) return;
        if ((prop && TEXT_PROPS.has(prop)) || PROSE.test(value)) add(n, value);
        return;
      }
      case "JSXElement":
      case "JSXFragment":
        walk(n[n.type === "JSXElement" ? "openingElement" : "openingFragment"], prop);
        for (const child of n["children"] as Node[])
          walk(child, child.type === "JSXExpressionContainer" ? "{}" : undefined);
        return;
      case "JSXAttribute":
        walk(n["value"], (n["name"] as { name: string }).name);
        return;
      case "VariableDeclarator":
        walk(n["init"], (n["id"] as { name?: string }).name);
        return;
      case "Property": {
        const key = n["key"] as { name?: string; value?: string };
        walk(n["value"], key.name ?? key.value);
        return;
      }
      case "CallExpression": {
        const callee = n["callee"] as {
          name?: string;
          property?: { name?: string };
          object?: { name?: string };
        };
        const name = callee.name ?? callee.property?.name ?? "";
        // What a developer reads.
        if (CODE_CALLS.has(name) || callee.object?.name === "console") return;
        break;
      }
      // A developer's error. One a person reads is worded from a dictionary where it is thrown.
      case "ThrowStatement":
        return;
      case "BinaryExpression":
        if (/^([!=]==?|in)$/.test(n["operator"] as string)) return;
        break;
      case "SwitchCase":
        walk(n["consequent"], prop);
        return;
    }
    for (const [key, child] of Object.entries(n))
      if (key !== "type" && child && typeof child === "object") walk(child, prop);
  };
  walk(program);
  return found;
}
