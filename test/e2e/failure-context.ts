// What a failing browser test leaves behind: a few lines in the log, under the test's error, and
// files (a screenshot, the accessibility tree, a trace when one was recorded) in a folder the
// workflows upload. A flake seen once in CI can't be looked at again, so it has to say enough.
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Browser, BrowserContext, Page } from "playwright-core";

export const artifactsDir = () =>
  process.env["E2E_ARTIFACTS_DIR"] ?? join(tmpdir(), "pad-e2e-failures");

type Logged = { level: string; message: unknown; cause?: string | undefined };

/** A page that hangs or has closed must not hold up, or hide, the failure being reported. */
const or = <T>(work: Promise<T>, fallback: T) =>
  Promise.race([work.catch(() => fallback), Bun.sleep(3_000).then(() => fallback)]);

const line = (text: string) => text.replaceAll(/\s+/g, " ").trim().slice(0, 200);

// The bundle's files are all the same news; what the app asked the server is what differs.
const ASKED = /\/(api|oauth|mcp)\//;

async function requests(page: Page) {
  const asked = (await or(page.requests(), [])).filter((r) => ASKED.test(r.url())).slice(-15);
  return Promise.all(
    asked.map(async (r) => {
      const failed = r.failure()?.errorText;
      const status = failed ?? r.existingResponse()?.status() ?? "pending";
      const { pathname, search } = new URL(r.url());
      return line(`${status} ${r.method()} ${pathname}${search}`);
    }),
  );
}

const focused = (page: Page) =>
  or(
    page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return "nothing";
      const name = el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()} "${name.slice(0, 80)}"`;
    }),
    "unknown",
  );

async function describePage(page: Page, at: string) {
  await or(page.screenshot({ path: `${at}.png` }), undefined);
  const tree = await or(page.locator("body").ariaSnapshot({ timeout: 2_000 }), "");
  if (tree) writeFileSync(`${at}.aria.yml`, tree);
  const errors = (await or(page.pageErrors(), [])).map((e) => line(`uncaught ${e.message}`));
  const console = (await or(page.consoleMessages(), []))
    // Every test blocks the service worker, and every page says so.
    .filter(
      (m) =>
        (m.type() === "error" || m.type() === "warning") &&
        !m.text().includes("blocked by Playwright"),
    )
    .map((m) => line(`console ${m.type()}: ${m.text()}`));
  return [
    `  url: ${page.url()}`,
    `  focused: ${line(await focused(page))}`,
    ...[...errors, ...console].slice(-8).map((l) => `  ${l}`),
    ...(await requests(page)).map((l) => `  ${l}`),
  ];
}

const slug = (name: string) =>
  name
    .replaceAll(/[^\w]+/g, "-")
    .replaceAll(/^-|-$/g, "")
    .slice(0, 100);

async function keepTrace(context: BrowserContext, path: string) {
  // Refused when no trace was started, which is every run but a traced one (E2E_TRACE).
  await or(context.tracing.stop({ path }), undefined);
}

/**
 * Describes every page still open in `browsers`, and the server's latest warnings and errors,
 * keeping the files under `dir` in a folder named after the test.
 */
export async function failureContext(
  name: string,
  browsers: Browser[],
  logs: Logged[],
  dir = artifactsDir(),
) {
  const folder = join(dir, slug(name));
  mkdirSync(folder, { recursive: true });
  const contexts = browsers.flatMap((b) => b.contexts());
  const out = [`context of "${name}" (files: ${folder})`];
  let n = 0;
  for (const context of contexts) {
    for (const page of context.pages()) {
      n++;
      out.push(`page ${n}:`, ...(await describePage(page, join(folder, `page-${n}`))));
    }
    await keepTrace(context, join(folder, `trace-${contexts.indexOf(context) + 1}.zip`));
  }
  const bad = logs.filter((l) => /warn|error|fatal/i.test(l.level)).slice(-5);
  out.push(...bad.map((l) => line(`server ${l.level}: ${String(l.message)} ${l.cause ?? ""}`)));
  // Printed above the error, which must not be pushed out of what a report keeps.
  return out.slice(0, 50).join("\n");
}
