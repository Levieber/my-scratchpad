#!/usr/bin/env bun
// Sketches (src/app/ui/components/dev/prototypes/) as one HTML file to open and click, for whoever
// decides on them without this checkout, such as from a pull request:
//
//   bun run prototype:page <name>... [--out <file.html>]
//   bun run pr:artifact <pull request> <file.html>
//
// Several names give one page that switches between them. The file loads nothing: its code and
// styles are inside, since a published page is alone in a frame without network.
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { PROTOTYPES, prototypeBySlug } from "@/app/ui/components/dev/prototypes/registry";

import tailwind from "./tailwind";

const ROOT = join(import.meta.dir, "..");

/** The one file that bundling `entry` gives, as text; more than one couldn't go in the page. */
async function bundle(entry: string) {
  const built = await Bun.build({
    entrypoints: [join(ROOT, entry)],
    root: ROOT,
    target: "browser",
    minify: true,
    plugins: [tailwind],
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const [file, ...others] = built.outputs;
  if (!file || others.length)
    throw new Error(`${entry} gives ${built.outputs.length} files, and a page has one`);
  return file.text();
}

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** The page with the sketches named `slugs`, in that order. */
export async function prototypePage(slugs: readonly string[]) {
  const [style, code] = await Promise.all([
    bundle("src/shared/ui/styles/index.css"),
    bundle("src/app/ui/components/dev/prototype-page.tsx"),
  ]);
  const title = slugs.map((slug) => prototypeBySlug(slug)?.title ?? slug).join(" / ");
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(title)}</title><style>${style.replaceAll("</style", "<\\/style")}</style></head>`,
    `<body><div id="root" data-sketches="${escape(slugs.join(" "))}"></div>`,
    `<script type="module">${code.replaceAll("</script", "<\\/script")}</script></body></html>`,
  ].join("");
}

if (import.meta.main) {
  const { positionals: slugs, values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: "string" } },
  });
  const unknown = slugs.filter((slug) => !prototypeBySlug(slug));
  if (!slugs.length || unknown.length) {
    if (unknown.length) console.error(`No sketch is registered as ${unknown.join(", ")}.`);
    console.error("Usage: bun run prototype:page <name>... [--out <file.html>]");
    console.error(`Names: ${PROTOTYPES.map((p) => p.slug).join(", ")}`);
    process.exit(2);
  }
  const out = resolve(values.out ?? join(ROOT, "dist", "prototypes", `${slugs.join("-")}.html`));
  await Bun.write(out, await prototypePage(slugs));
  console.log(out);
}
