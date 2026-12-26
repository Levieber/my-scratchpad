import { expect } from "bun:test";

import { describeE2E, eventually, test, testIn, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";
import type { Locator, Page } from "playwright-core";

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
        if (given.how === "drop")
          return el.dispatchEvent(new DragEvent("drop", { ...init, dataTransfer: data }));
        // Firefox empties what a made-up paste is given, though not a person's.
        const paste = new ClipboardEvent("paste", init);
        Object.defineProperty(paste, "clipboardData", { value: data });
        return el.dispatchEvent(paste);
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

  // No browser of these tests can open HEIC, only Apple's: an image under its name stands in for one.
  test("a HEIC photo the browser can open is sent as a JPEG, and one it can't says what to do", async () => {
    const { page, text } = await write("");
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().includes("/api/files"),
    );
    await give(page, "drop", [{ name: "IMG_2041.HEIC", bytes: [...PNG] }]);
    expect(new URL((await sent).url()).searchParams.get("name")).toBe("IMG_2041.jpg");
    expect(await text.inputValue()).toMatch(/^!\[IMG_2041\]\(\/api\/files\/[\w-]+\)$/);
    const before = await text.inputValue();
    await give(page, "drop", [{ name: "IMG_2042.heic", bytes: [1, 2, 3] }]);
    await page
      .getByText("IMG_2042.heic wasn't added: this browser can't open HEIC photos")
      .waitFor();
    expect(await text.inputValue()).toBe(before);
  });

  test("a HEIC photo ready after another note is opened stays out of that note", async () => {
    const other = await app.api.create({ title: "Porto", body: "other" });
    const { page, text } = await write("first");
    await page.evaluate(() => {
      const { value: decode } = Object.getOwnPropertyDescriptor(
        HTMLImageElement.prototype,
        "decode",
      ) as { value: (this: HTMLImageElement) => Promise<void> };
      const { promise: opened, resolve: open } = Promise.withResolvers<void>();
      addEventListener("photo-opened", () => open(), { once: true });
      HTMLImageElement.prototype.decode = async function () {
        await opened;
        return decode.call(this);
      };
    });
    await give(page, "drop", [{ name: "IMG_2041.heic", bytes: [...PNG] }]);
    await page.evaluate((path) => {
      history.pushState(null, "", path);
      dispatchEvent(new PopStateEvent("popstate"));
    }, notePath(other.id));
    await page.getByRole("tab", { name: "Write" }).click();
    await eventually(async () => expect(await text.inputValue()).toBe("other"));
    await page.evaluate(() => dispatchEvent(new Event("photo-opened")));
    // Long enough for the photo to be a JPEG, which takes a few milliseconds at this size.
    await page.waitForTimeout(500);
    expect(await text.inputValue()).toBe("other");
  });

  test("a HEIC photo larger than a canvas may be is made smaller, not lost", async () => {
    const { page, text } = await write("");
    const photo = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(5000, 4000);
      canvas.getContext("2d")!.fillRect(0, 0, 5000, 4000);
      return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
    });
    await give(page, "drop", [{ name: "large.heif", bytes: photo }]);
    await eventually(async () => expect(await text.inputValue()).toContain("![large]"));
    await page.getByRole("list", { name: "Files being sent" }).waitFor({ state: "detached" });
    await page.getByRole("tab", { name: "Read" }).click();
    const shown = page.locator("img[alt='large'][src^='/api/files/']");
    await eventually(async () =>
      expect(
        await shown.evaluate(({ naturalWidth, naturalHeight }: HTMLImageElement) => [
          naturalWidth,
          naturalHeight,
        ]),
      ).toEqual([4579, 3663]),
    );
  });

  test("HEIC can be picked, but not in Safari, which then hands a photo over as JPEG", async () => {
    const { page } = await write("");
    const accept = await page.locator("input[type=file]").getAttribute("accept");
    const apple = await page.evaluate(() => /Apple/.test(navigator.vendor));
    expect(accept!.split(",").includes(".heic")).toBe(!apple);
  });

  // WebKit keeps no file in a private window, which every page here is.
  testIn("chrome", "firefox")(
    "a file added offline waits on the device, survives closing the tab, and is sent later",
    async () => {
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
      // As a person closes it: the note's edit, not autosaved yet, is stored as the page unloads.
      const closed = page.waitForEvent("close");
      await page.close({ runBeforeUnload: true });
      await closed;
      await context.setOffline(false);
      const next = await context.newPage();
      await next.goto(notePath(note.id));
      await eventually(async () =>
        expect((await fetch(new URL(`/api/files/${id}`, app.server.url))).status).toBe(200),
      );
      await next.getByRole("tab", { name: "Read" }).click();
      await next.locator(`img[src='/api/files/${id}']`).waitFor();
    },
  );

  test("the text under an image stays where it is as the server's takes the place of the device's", async () => {
    const note = await app.api.create({ title: "Still", body: "Above\n\nBelow" });
    const page = await app.open(390, notePath(note.id));
    const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
    const { promise: shown, resolve: show } = Promise.withResolvers<void>();
    await page.route("**/api/files?*", async (route) => {
      await arrived;
      await route.continue();
    });
    await page.route("**/api/files/*", async (route) => {
      await shown;
      await route.continue();
    });
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByRole("textbox", { name: "Body" });
    await body.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(5, 5);
    });
    const photo = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(900, 600);
      canvas.getContext("2d")!.fillRect(0, 0, 900, 600);
      return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
    });
    await give(page, "paste", [{ name: "photo.png", bytes: photo }]);
    await page.getByRole("tab", { name: "Read" }).click();
    const top = () =>
      page.getByText("Below", { exact: true }).evaluate((el) => el.getBoundingClientRect().top);
    const picture = page.getByRole("img", { name: "photo" });
    await page.waitForFunction(
      () => document.querySelector<HTMLImageElement>("img[alt='photo']")?.naturalWidth === 900,
    );
    const before = await top();
    arrive();
    await eventually(async () =>
      expect(await picture.getAttribute("src")).toStartWith("/api/files/"),
    );
    // The server's image is asked for and hasn't come.
    expect(Math.abs((await top()) - before)).toBeLessThan(1);
    show();
    await page.waitForFunction(
      () => document.querySelector<HTMLImageElement>("img[alt='photo']")?.naturalWidth === 900,
    );
    expect(Math.abs((await top()) - before)).toBeLessThan(1);
  });

  // In Firefox and WebKit the text moves by the strip's height as the strip goes. Firefox scrolls on
  // through the room left for it under the text; why WebKit does it isn't known.
  testIn("chrome")(
    "writing at the end of a long note, the text stays where it is as a file finishes",
    async () => {
      const { page, text } = await write("line\n".repeat(80), 390);
      const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
      await page.route("**/api/files?*", async (route) => {
        await arrived;
        await route.continue();
      });
      await text.press("Control+End");
      await give(page, "paste", [image]);
      const list = page.getByRole("list", { name: "Files being sent" });
      await list.waitFor();
      await text.press("Control+End");
      await text.pressSequentially("more");
      const scrolled = () => text.evaluate((el) => el.scrollTop);
      const before = await scrolled();
      expect(before).toBeGreaterThan(0);
      arrive();
      await list.waitFor({ state: "detached" });
      expect(await scrolled()).toBe(before);
    },
  );

  test("a refused file says why and can be tried again, or given up with its line", async () => {
    const { page, text } = await write("note", 320);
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
    // The smallest phone has room for it all: the tools on one line, and the strip over nothing.
    const box = async (of: Locator) => (await of.boundingBox())!;
    expect((await box(page.getByRole("toolbar"))).height).toBeLessThan(50);
    const strip = await box(list.locator(".."));
    expect(strip.y + strip.height).toBeLessThanOrEqual((await box(page.locator("main footer"))).y);
    await list.getByRole("button", { name: "Remove tram.png" }).click();
    expect(await text.inputValue()).toMatch(/^note\n\n\[plan\.pdf\]\([^)]+\)$/);
    refuse = false;
    await again.click();
    await list.waitFor({ state: "detached" });
  });

  test("a damaged image shows as a file that was refused, not as a broken picture", async () => {
    const { page } = await write("note");
    await give(page, "paste", [{ name: "photo.png", bytes: [1, 2, 3] }]);
    const why = "The image can't be read as PNG, JPEG, WebP or GIF";
    await page.getByRole("list", { name: "Files being sent" }).getByText(why).waitFor();
    expect(await page.locator("img[src^='blob:']").count()).toBe(0);
    await page.getByRole("tab", { name: "Read" }).click();
    await page.getByText(why).waitFor();
    await page.getByRole("button", { name: "Try again" }).waitFor();
    expect(await page.locator("img[src^='blob:']").count()).toBe(0);
  });

  // Only Chrome can be told to forget its own copies.
  testIn("chrome")(
    "an image seen before shows offline; one never seen says so until there is a connection",
    async () => {
      const [seen, unseen] = await Promise.all([
        send("seen.png", new Uint8Array(PNG)),
        send("unseen.png", new Uint8Array(PNG)),
      ]);
      const note = await app.api.create({ title: "Seen", body: `![seen](${seen.url})` });
      const other = await app.api.create({ title: "Unseen", body: `![unseen](${unseen.url})` });
      // The service worker, unlike `app.context()`, is allowed.
      const context = await app.browser.newContext({
        baseURL: app.server.url.href,
        locale: "en-US",
      });
      const shown = (page: Page, alt: string) =>
        page.waitForFunction(
          (name) =>
            document.querySelector<HTMLImageElement>(`img[alt='${name}']`)?.naturalWidth === 1,
          alt,
        );
      const kept = (page: Page) =>
        page.evaluate(async () => {
          const images = await (await caches.open("scratchpad-images")).keys();
          return images.map(({ url }) => new URL(url).pathname);
        });
      try {
        const page = await context.newPage();
        await page.goto(notePath(other.id));
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // Its text is kept, and its image isn't.
        await page.reload();
        await shown(page, "unseen");
        await eventually(async () => expect(await kept(page)).toEqual([unseen.url]));
        await page.evaluate(() => caches.delete("scratchpad-images"));
        await page.goto(notePath(note.id));
        await shown(page, "seen");
        await eventually(async () => expect(await kept(page)).toEqual([seen.url]));
        // The browser's own cache would show both.
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.clearBrowserCache");
        await context.setOffline(true);
        await page.goto(notePath(note.id));
        await shown(page, "seen");
        await page.goto(notePath(other.id));
        await page.getByText("the image can't be shown now").waitFor();
        await context.setOffline(false);
        await shown(page, "unseen");
      } finally {
        await context.close();
      }
    },
    40_000,
  );

  test("a visitor sees a shared note's image, opens its PDF and saves the rest", async () => {
    const [picture, pdf, zip] = await Promise.all([
      send("tram.png", new Uint8Array(PNG)),
      send("plan.pdf", new Uint8Array(Buffer.from("%PDF-1.4"))),
      send("photos.zip", new Uint8Array([80, 75, 3, 4])),
    ]);
    const note = await app.api.create({
      title: "Lisbon",
      body: `![tram](${picture.url})\n\n[plan](${pdf.url})\n\nAlso [the photos](${zip.url}) and [an old map](/api/files/nowhere00).`,
    });
    const { share } = await app.api.share(note.id);
    const page = await (await app.context(320)).newPage();
    const refused: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) refused.push(res.url());
    });
    await page.goto(share.path);
    await page.waitForFunction(
      () => document.querySelector<HTMLImageElement>("img[alt='tram']")?.naturalWidth === 1,
    );
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "the photos" }).click();
    expect((await saved).suggestedFilename()).toBe("photos.zip");
    // A browser that shows no PDF, as Playwright's Firefox and WebKit, saves it instead: at once, so
    // it is listened for from before the tab opens.
    let downloaded = "";
    page.context().on("page", (tab) => tab.on("download", (file) => (downloaded = file.url())));
    const opened = page.waitForEvent("popup");
    await page.getByRole("button", { name: /^plan\.pdf/ }).click();
    const tab = await opened;
    await eventually(async () => expect(downloaded || tab.url()).toStartWith("blob:"));
    // What isn't here is only named, and nothing the page did was refused.
    expect(await page.getByText("an old map").count()).toBe(1);
    expect(await page.getByRole("link", { name: "an old map" }).count()).toBe(0);
    expect(refused).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    // Trying again would never work once the link is revoked, so it isn't offered.
    await fetch(new URL(`/api/notes/${note.id}/share`, app.server.url), { method: "DELETE" });
    await page.getByRole("button", { name: "the photos" }).click();
    await page.getByText("photos.zip isn't shared any more").waitFor();
  });

  test("what the server can't hand over says so once, with a button to try again", async () => {
    const picture = await send("tram.png", new Uint8Array(PNG));
    const zip = await send("photos.zip", new Uint8Array([80, 75, 3, 4]));
    const note = await app.api.create({
      title: "Lisbon",
      body: `![Tram 28](${picture.url})\n\nAnd [the photos](${zip.url}).`,
    });
    const { share } = await app.api.share(note.id);
    const page = await (await app.context(320)).newPage();
    let down = true;
    await page.route("**/api/shared/files/*", (route) =>
      down
        ? route.fulfill({ status: 502, json: { error: "filesUnavailable", message: "Down" } })
        : route.continue(),
    );
    await page.goto(share.path);
    await page.getByText("the image can't be shown now").waitFor();
    const written = page.getByText(/^Tram 28/).filter({ visible: true });
    const wide = await written.evaluateAll(
      (all) => all.filter((el) => el.getBoundingClientRect().width > 1).length,
    );
    expect(wide).toBe(1);

    // Both the file and the image can be asked for again, right where they failed.
    await page.getByRole("button", { name: "the photos" }).click();
    await page.getByText("photos.zip couldn't be opened").waitFor();
    down = false;
    const saved = page.waitForEvent("download");
    await page.locator("[data-sonner-toast]").getByRole("button", { name: "Try again" }).click();
    expect((await saved).suggestedFilename()).toBe("photos.zip");
    await page.locator("figure").getByRole("button", { name: "Try again" }).click();
    await page.waitForFunction(
      () => document.querySelector<HTMLImageElement>("img[alt='Tram 28']")?.naturalWidth === 1,
    );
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
      const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", { value: clipboardData });
      el.dispatchEvent(paste);
    });
    await page.getByText("This server doesn't keep files, so nothing was added").waitFor();
    expect(await text.inputValue()).toBe("note");
  });
});
