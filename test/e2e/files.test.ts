import { expect } from "bun:test";

import { describeE2E, eventually, test, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";
import type { Page } from "playwright-core";

import { notePath } from "@/shared/domain/pages";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

describeE2E("a note's files", () => {
  const { bucket } = memoryBucket();
  const app = useApp({ bucket });

  const send = async (name: string, data: Uint8Array<ArrayBuffer>) => {
    const res = await fetch(new URL(`/api/files?name=${name}`, app.server.url), {
      method: "POST",
      body: data,
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { id: string; url: string };
  };

  test("an image shows and a file is a card, on a phone too, and one not here yet appears", async () => {
    const [image, zip] = await Promise.all([
      send("tram.png", new Uint8Array(PNG)),
      send("a-very-long-name-of-an-archive-of-photos.zip", new Uint8Array([80, 75, 3, 4])),
    ]);
    const note = await app.api.create({
      title: "Lisbon",
      body: `Look:\n![Tram 28](${image.url})\n[photos](${zip.url})`,
    });
    const page = await app.open(320, notePath(note.id));
    const picture = page.getByRole("img", { name: "Tram 28" });
    await picture.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>("img[alt='Tram 28']");
      return img?.complete && img.naturalWidth === 1;
    });
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: /archive-of-photos\.zip/ }).click();
    expect((await download).suggestedFilename()).toEndWith("photos.zip");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test("an image that can't be read says so in its place", async () => {
    const note = await app.api.create({
      title: "Missing",
      body: "![Tram 28](/api/files/nowhere00)",
    });
    const page = await app.open(1280, notePath(note.id));
    await page.getByText("the image can't be shown now").waitFor();
  });

  /** Hands files to the page as `how` does, since a test can't hold a mouse with a file on it. */
  const give = (
    page: Page,
    how: "paste" | "drop",
    files: { name: string; bytes: number[]; repeat?: number }[],
    text?: string,
  ) =>
    page.getByRole("textbox", { name: "Body" }).evaluate(
      (el, given) => {
        const data = new DataTransfer();
        for (const { name, bytes, repeat = 1 } of given.files)
          data.items.add(
            new File(
              Array.from({ length: repeat }, () => new Uint8Array(bytes)),
              name,
            ),
          );
        if (given.text) data.setData("text/plain", given.text);
        const init = { bubbles: true, cancelable: true };
        el.dispatchEvent(
          given.how === "paste"
            ? new ClipboardEvent("paste", { ...init, clipboardData: data })
            : new DragEvent("drop", { ...init, dataTransfer: data }),
        );
      },
      { how, files, text },
    );
  const write = async (body: string, width?: number) => {
    const note = await app.api.create({ title: "Lisbon", body });
    const page = await app.open(width, notePath(note.id));
    await page.getByRole("tab", { name: "Write" }).click();
    const text = page.getByRole("textbox", { name: "Body" });
    await text.waitFor();
    return { note, page, text };
  };
  const image = { name: "tram.png", bytes: [...PNG] };

  test("a pasted image goes in at the cursor, is sent, and shows in Read", async () => {
    const { note, page, text } = await write("before after");
    await text.focus();
    await text.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7));
    await give(page, "paste", [image]);
    expect(await text.inputValue()).toMatch(
      /^before \n\n!\[tram\]\(\/api\/files\/[\w-]+\)\n\nafter$/,
    );
    await page.getByRole("list", { name: "Files being sent" }).waitFor({ state: "detached" });
    await page.getByRole("tab", { name: "Read" }).click();
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLImageElement>("img[alt='tram'][src^='/api/files/']")
          ?.naturalWidth === 1,
    );
    await eventually(async () =>
      expect((await app.api.get(note.id)).body).toContain("![tram](/api/files/"),
    );
  });

  test("text copied with a picture of itself pastes as text", async () => {
    const { page, text } = await write("a");
    await give(page, "paste", [image], "the text");
    expect(await text.inputValue()).toBe("a");
  });

  test("files are dropped or picked, and what can't be kept says why without touching the note", async () => {
    const { page, text } = await write("");
    await give(page, "drop", [
      { name: "page.html", bytes: [60] },
      { name: "plan.pdf", bytes: [1, 2] },
    ]);
    await page.getByText("page.html wasn't added: this kind of file can't be kept").waitFor();
    expect(await text.inputValue()).toMatch(/^\[plan\.pdf\]\(\/api\/files\/[\w-]+\)$/);
    await give(page, "drop", [{ name: "big.zip", bytes: Array(1024).fill(1), repeat: 10_241 }]);
    await page.getByText("big.zip wasn't added: it is over 10 MB").waitFor();
    expect(await text.inputValue()).not.toContain("big.zip");
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "budget.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") });
    expect(await text.inputValue()).toMatch(/plan\.pdf.*\n\n\[budget\.csv\]/);
  });

  test("a file added offline waits on the device, survives closing the tab, and is sent later", async () => {
    const { note, page, text } = await write("note");
    await page.context().setOffline(true);
    await give(page, "paste", [image]);
    await page.getByText("Kept on this device, sent when you're back online").waitFor();
    // Read shows it from the device meanwhile.
    await page.getByRole("tab", { name: "Read" }).click();
    await page.locator("img[alt='tram'][src^='blob:']").waitFor();
    await page.getByRole("tab", { name: "Write" }).click();
    const id = /files\/([\w-]+)/.exec(await text.inputValue())![1]!;
    const context = page.context();
    await page.close();
    await context.setOffline(false);
    const next = await context.newPage();
    await next.goto(notePath(note.id));
    await eventually(async () =>
      expect((await fetch(new URL(`/api/files/${id}`, app.server.url))).status).toBe(200),
    );
    await next.getByRole("tab", { name: "Read" }).click();
    await next.locator(`img[src='/api/files/${id}']`).waitFor();
  });

  test("a refused file says why and can be tried again, or given up with its line", async () => {
    const { page, text } = await write("note");
    let refuse = true;
    await page.route(/\/api\/files\?/, (route) =>
      refuse
        ? route.fulfill({ status: 413, json: { error: "fileQuotaReached", message: "Full" } })
        : route.continue(),
    );
    await give(page, "paste", [image, { name: "plan.pdf", bytes: [1] }]);
    const list = page.getByRole("list", { name: "Files being sent" });
    const again = list.getByRole("button", { name: "Try again" });
    await eventually(async () => expect(await again.count()).toBe(2));
    await list.getByRole("button", { name: "Remove tram.png" }).click();
    expect(await text.inputValue()).toMatch(/^note\n\n\[plan\.pdf\]\([^)]+\)$/);
    refuse = false;
    await again.click();
    await list.waitFor({ state: "detached" });
  });
});

describeE2E("a server that keeps no files", () => {
  const app = useApp();

  test("the button is off, and a paste says why nothing was added", async () => {
    const note = await app.api.create({ title: "Lisbon", body: "note" });
    const page = await app.open(390, notePath(note.id));
    await page.getByRole("tab", { name: "Write" }).click();
    const button = page.getByRole("button", { name: "Add an image or a file" });
    await eventually(async () => expect(await button.isDisabled()).toBe(true));
    const text = page.getByRole("textbox", { name: "Body" });
    await text.evaluate((el) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File(["x"], "a.png"));
      el.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }),
      );
    });
    await page.getByText("This server doesn't keep files, so nothing was added").waitFor();
    expect(await text.inputValue()).toBe("note");
  });
});
