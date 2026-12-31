import { describe, expect, test } from "bun:test";

import { parseComponentBlock } from "@/modules/blocks/domain/components";
import {
  defaultAnswers,
  formEntry,
  formTemplate,
  type PadFormData,
} from "@/modules/blocks/domain/forms";
import { readValue } from "@/modules/properties/domain/properties";
import { ruled } from "@/shared/domain/rules";

const form: PadFormData = {
  into: "this",
  tags: ["transaction"],
  title: "description",
  fields: [
    { name: "description", label: "What", type: "text", required: true },
    { name: "amount", label: "Amount", type: "money", required: true },
    {
      name: "category",
      label: "Category",
      type: "choice",
      required: false,
      choices: ["food", "rent"],
    },
    { name: "when", label: "When", type: "date", required: false, default: "today" },
    { name: "note", label: "Note", type: "long", required: false },
  ],
};

const today = "2026-12-15";

describe("defaultAnswers", () => {
  const starting = (field: { default?: string; currency?: string }) =>
    defaultAnswers(
      {
        ...form,
        fields: [{ name: "amount", label: "Amount", type: "money", required: true, ...field }],
      },
      today,
      "usd",
    )["amount"];

  test("a plain money default starts in the currency the form shows", () => {
    expect(starting({ default: "-50", currency: "brl" })).toBe("brl-50");
    expect(starting({ default: "-50" })).toBe("usd-50");
    expect(starting({ default: "eur7", currency: "brl" })).toBe("eur7");
    expect(starting({ currency: "brl" })).toBe("");
  });
});

describe("formEntry", () => {
  test("makes properties from typed answers and the title from the title field", () => {
    const result = formEntry(
      form,
      { description: "Lunch", amount: "brl-42.50", category: "Food" },
      today,
    );
    expect(result).toEqual({
      ok: true,
      entry: {
        title: "Lunch",
        tags: ["transaction", "amount:brl-42.50", "category:food", "when:2026-12-15"],
        body: "",
      },
    });
  });

  test("puts text and long answers in the body as labelled lines", () => {
    const { title: _title, ...untitled } = form;
    const result = formEntry(
      untitled,
      { description: "Lunch", amount: "usd-3", note: "a\nb" },
      today,
    );
    expect(result.ok && result.entry.body).toBe("**What:** Lunch\n\n**Note:** a  \nb");
    expect(result.ok && result.entry.title).toBe("**What:** Lunch");
  });

  test("an amount keeps the sign it was typed with", () => {
    const withCurrency = {
      ...form,
      fields: form.fields.map((f) => (f.name === "amount" ? { ...f, currency: "brl" } : f)),
    };
    const kept = (amount: string): unknown => {
      const result = formEntry(withCurrency, { description: "x", amount }, today);
      const tag = result.ok && result.entry.tags.find((t) => t.startsWith("amount:"));
      return tag ? readValue(tag.slice("amount:".length)) : result;
    };
    const brl = (number: number) => ({ type: "money", currency: "brl", number });
    expect(kept("10")).toEqual(brl(10));
    expect(kept("-10")).toEqual(brl(-10));
    expect(kept("brl42.50")).toEqual(brl(42.5));
    expect(kept("BRL-42.50")).toEqual(brl(-42.5));
  });

  test("reports each wrong field", () => {
    const result = formEntry(
      form,
      { amount: "10", category: "fun", when: "tomorrow", extra: "1" },
      today,
    );
    expect(result).toEqual({
      ok: false,
      errors: [
        { field: "extra", ...ruled("formUnknownField") },
        { field: "description", ...ruled("formRequired") },
        { field: "amount", ...ruled("formCurrency") },
        { field: "category", ...ruled("formChoice", "food", "rent") },
        { field: "when", ...ruled("formDate") },
      ],
    });
  });

  test("starts a date at today", () => {
    expect(defaultAnswers(form, today, "usd")["when"]).toBe(today);
  });
});

describe("formTemplate", () => {
  test("is a form that reads, for this note or a page's id", () => {
    for (const into of ["this", "k3j9x0abc12"]) {
      const block = formTemplate(into);
      const code = block.split("\n").slice(1, -1).join("\n");
      expect(parseComponentBlock("pad-form", undefined, code)).toMatchObject({
        status: "ok",
        component: { data: { into, title: "title" } },
      });
    }
  });
});
