// The PWA's language: the browser's, unless one is chosen in Settings.
import { expect } from "bun:test";

import { describeE2E, test, type App, useApp } from "@test/e2e/support";

/** A page of a browser set to Portuguese. */
async function openPtBr(app: App, path: string) {
  const page = await (await app.context(1280, "pt-BR")).newPage();
  await page.goto(path);
  return page;
}

describeE2E("language", () => {
  const app = useApp();

  test("follows the browser's, leaving what a person wrote and search operators as typed", async () => {
    await app.api.create({ title: "Groceries", body: "Milk", tags: ["shopping"] });
    const page = await openPtBr(app, "/notes");
    await page.getByRole("heading", { name: "Todas as notas" }).waitFor();
    expect(await page.locator("html").getAttribute("lang")).toBe("pt-BR");
    await page.getByRole("button", { name: "Groceries", exact: true }).waitFor();
    await page.getByRole("button", { name: "#shopping" }).first().waitFor();
    const search = page.getByRole("combobox", { name: "Buscar" });
    await search.fill("author:");
    await page.getByRole("option", { name: "author:human" }).waitFor();
  });

  test("is the one chosen in Settings, until the browser's is chosen again", async () => {
    const page = await app.open(1280, "/settings");
    const choose = async (picker: RegExp, option: string | RegExp) => {
      await page.getByRole("button", { name: picker }).click();
      await page.getByRole("radio", { name: option }).click();
    };
    await choose(/^Language/, "Português (Brasil)");
    await page.getByRole("heading", { name: "Configurações" }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Configurações" }).waitFor();
    await choose(/^Idioma/, /^Automático/);
    await page.getByRole("heading", { name: "Settings" }).waitFor();
  });

  test("words what an import couldn't take in it", async () => {
    const page = await openPtBr(app, "/account/backups");
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify([{ body: "" }, { id: "x", body: "bad id" }])),
    });
    await page.getByText("nota 1: precisa de um corpo ou um título").waitFor();
    // An id no export of the app has: the file was written by hand, so the line is all in English.
    await page.locator("li[lang=en]", { hasText: "note 2: id must be" }).waitFor();
  });

  test("words a refused file in it, the reason too", async () => {
    const page = await openPtBr(app, "/account/backups");
    await page.locator('input[type="file"]').setInputFiles({
      name: "future.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ format: "pad-export", version: 99, notes: [] })),
    });
    await page.getByRole("alert").filter({ hasText: "Este arquivo é da versão 99" }).waitFor();
  });

  test("words a form's wrong answers in it, and what was written by hand whole in English", async () => {
    await app.api.create({ title: "Gasto", body: "x", tags: ["gasto", "valor:brl-10"] });
    const { id } = await app.api.create({
      title: "Formulário",
      body: [
        "```pad-form",
        'into = "Página que não existe"',
        "[[field]]",
        'name = "valor"',
        'label = "Valor"',
        'type = "number"',
        "required = true",
        "```",
        "",
        "```pad-progress",
        'label = "Meta"',
        'query = "#gasto"',
        'current = "sum(valor)"',
        'target = "usd 5"',
        "```",
        "",
        "```pad-view",
        'query = "x"',
        "limit = 0",
        "```",
      ].join("\n"),
    });
    const page = await openPtBr(app, `/notes/${id}`);
    const form = page.locator("[data-slot=pad-form]");
    await form.getByRole("button").first().click();
    await form.getByText("Obrigatório", { exact: true }).waitFor();
    await form.getByRole("textbox").fill("dez");
    await form.getByRole("button").first().click();
    await form.getByText("Digite um número, como 42.5").waitFor();
    await form.getByRole("textbox").fill("10");
    await form.getByRole("button").first().click();
    await form.getByText("Nenhuma nota tem o título “Página que não existe”").waitFor();
    // One voice for each: the element says its language, and nothing of the other is in it.
    const failed = page.locator("[data-slot=pad-progress] [lang=en]");
    expect(await failed.textContent()).toMatch(
      /^The totals can't be calculated: .*one and the same/,
    );
    const callout = page.locator("[data-slot=pad-component-error] [lang=en]");
    expect(await callout.textContent()).toBe(
      'pad-view block couldn\'t be parsed: Invalid "limit": expected a positive integer (1–50).',
    );
  }, 30_000);

  test("words the server's refusal in it", async () => {
    const view = { name: "Taken", query: "bread" };
    await app.api.saveView(view);
    const page = await openPtBr(app, "/notes?q=milk");
    await page.getByRole("button", { name: "Salvar visualização" }).click();
    await page.getByRole("textbox", { name: "Nome da visualização" }).fill(view.name);
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await page.getByText("Já existe uma visualização com este nome").waitFor();
  });
});
