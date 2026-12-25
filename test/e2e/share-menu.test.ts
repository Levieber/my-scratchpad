// What another app shares through the system's menu: the browser posts a form to the app, which the
// test does by hand, since no test can open that menu.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { type App, describeE2E, eventually, test, useApp } from "@test/e2e/support";
import { memoryBucket, TEST_OWNER } from "@test/support";
import type { BrowserContext, Page } from "playwright-core";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
type Shared = { name: string; mimeType: string; buffer: Buffer };
const PHOTO = { name: "IMG_2041.png", mimeType: "image/png", buffer: PNG };

/** The app as installed: with its service worker, which `app.context()` blocks. */
const installed = async (app: App, use: (page: Page, context: BrowserContext) => Promise<void>) => {
  const context = await app.browser.newContext({
    baseURL: app.server.url.href,
    locale: "en-US",
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await use(page, context);
  } finally {
    await context.close();
  }
};

const share = async (page: Page, fields: Record<string, string>, files: Shared[] = []) => {
  await page.evaluate((values) => {
    const form = document.createElement("form");
    Object.assign(form, { method: "POST", action: "/share-target" });
    form.enctype = "multipart/form-data";
    form.id = "shared";
    for (const [name, value] of Object.entries(values)) {
      const input = document.createElement("input");
      Object.assign(input, { name, value });
      form.append(input);
    }
    const input = document.createElement("input");
    Object.assign(input, { type: "file", name: "files", multiple: true });
    form.append(input);
    document.body.append(form);
  }, fields);
  await page.locator("#shared input[type=file]").setInputFiles(files);
  await page.evaluate(() => document.querySelector<HTMLFormElement>("#shared")!.submit());
};

describeE2E("sharing to the app from another", () => {
  const app = useApp({ bucket: memoryBucket().bucket });

  const body = (page: Page) => page.getByRole("textbox", { name: "Body" });
  const notes = async () => {
    const res = await fetch(new URL("/api/notes?limit=50", app.server.url));
    return ((await res.json()) as { title: string }[]).map(({ title }) => title);
  };

  test("photos and files become one note, called what the first is, and are sent", async () => {
    await installed(app, async (page) => {
      await share(page, {}, [
        PHOTO,
        { name: "Itinerary.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
      ]);
      await eventually(async () =>
        expect(await body(page).inputValue()).toMatch(
          /^!\[IMG_2041\]\(\/api\/files\/[\w-]+\)\n\n\[Itinerary\.pdf\]\(\/api\/files\/[\w-]+\)$/,
        ),
      );
      const id = /files\/([\w-]+)/.exec(await body(page).inputValue())![1]!;
      await eventually(async () =>
        expect((await fetch(new URL(`/api/files/${id}`, app.server.url))).status).toBe(200),
      );
      await eventually(async () => expect(await notes()).toContain("IMG_2041"));
      // Opened again, it makes no second note of it.
      await page.goto("/");
      await page
        .getByRole("link", { name: /IMG_2041/ })
        .or(page.getByText("IMG_2041"))
        .first()
        .waitFor();
      expect((await notes()).filter((title) => title === "IMG_2041")).toHaveLength(1);
    });
  });

  test("a page's title and address come before its files, and name the note", async () => {
    await installed(app, async (page) => {
      await share(page, { title: "Tram 28", url: "https://example.com/28" }, [PHOTO]);
      await eventually(async () =>
        expect(await body(page).inputValue()).toMatch(
          /^Tram 28\nhttps:\/\/example\.com\/28\n\n!\[IMG_2041\]/,
        ),
      );
      await eventually(async () => expect(await notes()).toContain("Tram 28"));
    });
  });

  test("shared with no connection, it waits here and is sent later", async () => {
    await installed(app, async (page, context) => {
      await context.setOffline(true);
      await share(page, { text: "From the tram" }, [PHOTO]);
      await page.getByText("Kept on this device, sent when you're back online").waitFor();
      const id = /files\/([\w-]+)/.exec(await body(page).inputValue())![1]!;
      await context.setOffline(false);
      await eventually(async () =>
        expect((await fetch(new URL(`/api/files/${id}`, app.server.url))).status).toBe(200),
      );
      await eventually(async () => expect(await notes()).toContain("From the tram"));
    });
  });

  test("a file that can't be kept says why, and makes no empty note", async () => {
    await installed(app, async (page) => {
      const before = await notes();
      await share(page, {}, [
        { name: "page.html", mimeType: "text/html", buffer: Buffer.from("<p>") },
      ]);
      await page.getByText("page.html wasn't added: this kind of file can't be kept").waitFor();
      expect(await notes()).toEqual(before);
    });
  });

  test("a photo of a kind that can't be kept says so, beside one that can", async () => {
    await installed(app, async (page) => {
      const heic = {
        name: "20261225_101500.heic",
        mimeType: "image/heic",
        buffer: Buffer.from("x"),
      };
      await share(page, {}, [heic, PHOTO]);
      await page.getByText("20261225_101500.heic wasn't added").waitFor();
      await eventually(async () =>
        expect(await body(page).inputValue()).toMatch(/^!\[IMG_2041\]\(\/api\/files\/[\w-]+\)$/),
      );
    });
  });

  test("the system is told what the app takes now, not what it took when first opened", async () => {
    await installed(app, async (page, context) => {
      await page.evaluate(async () => {
        const name = (await caches.keys()).find((key) => key.startsWith("scratchpad-v"));
        const old = new Response('{"name":"Old"}');
        await (await caches.open(name!)).put("/manifest.webmanifest", old);
      });
      await page.reload();
      const browser = await context.newCDPSession(page);
      const { data } = await browser.send("Page.getAppManifest");
      expect(JSON.parse(data!)).toHaveProperty("share_target.action", "/share-target");
    });
  });

  test("what never arrived is said, to be shared again", async () => {
    const page = await app.open(390, "/?shared=lost");
    await page.getByText("What you shared didn't arrive: share it again").waitFor();
    expect(new URL(page.url()).search).not.toContain("shared");
  });
});

describeE2E("sharing to an app nobody is signed in to", () => {
  const app = useApp({ token: "s3cret", bucket: memoryBucket().bucket });

  test("what was shared waits for the sign-in, and becomes a note then", async () => {
    await installed(app, async (page) => {
      await share(page, { text: "From the tram" }, [PHOTO]);
      await signInScreen(page).waitFor();
      await signIn(page, TEST_OWNER.password);
      await eventually(async () =>
        expect(await page.getByRole("textbox", { name: "Body" }).inputValue()).toMatch(
          /^From the tram\n\n!\[IMG_2041\]/,
        ),
      );
    });
  });
});
