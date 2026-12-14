// The PWA's language: the browser's, unless one is chosen in Settings.
import { expect, test } from "bun:test";

import { type App, describeE2E, useApp } from "@test/e2e/support";

/** A page of a browser set to Portuguese. */
async function openPtBr(app: App, path: string) {
  const context = await app.browser.newContext({
    baseURL: app.server.url.href,
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
    locale: "pt-BR",
  });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

describeE2E("language", () => {
  const app = useApp();

  test("follows the browser's, leaving what a person wrote and search operators as typed", async () => {
    await app.api.create({ title: "Groceries", body: "Milk", tags: ["shopping"] });
    const { context, page } = await openPtBr(app, "/notes");
    try {
      await page.getByRole("heading", { name: "Todas as notas" }).waitFor();
      expect(await page.locator("html").getAttribute("lang")).toBe("pt-BR");
      await page.getByRole("button", { name: "Groceries", exact: true }).waitFor();
      await page.getByRole("button", { name: "#shopping" }).first().waitFor();
      const search = page.getByRole("combobox", { name: "Buscar" });
      await search.fill("author:");
      await page.getByRole("option", { name: "author:human" }).waitFor();
    } finally {
      await context.close();
    }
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

  test("words the server's refusal in it", async () => {
    const { context, page } = await openPtBr(app, "/notes");
    try {
      const view = { name: "Taken", query: "bread" };
      await app.api.saveView(view);
      await page.goto("/notes?q=milk");
      await page.getByRole("button", { name: "Salvar visualização" }).click();
      await page.getByRole("textbox", { name: "Nome da visualização" }).fill(view.name);
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByText("Já existe uma visualização com este nome").waitFor();
    } finally {
      await context.close();
    }
  });
});
