import { expect } from "bun:test";

import { describeE2E, test, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";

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
});
