import { describe, expect, test } from "bun:test";

import { parseMarkdown } from "@tanstack/markdown/parser";
import { renderToStaticMarkup } from "react-dom/server";

import { readNote } from "@/modules/blocks/ui/helpers/note-markdown";
import { NoteMarkdown } from "@/modules/editor/ui/components/note-markdown";
import { toggleTask } from "@/modules/editor/ui/helpers/checklist-edit";
import { tasks } from "@/modules/notes/domain/checklist";
import { asPageReads } from "@/modules/notes/domain/task-text";

const render = (body: string, editable = true) =>
  renderToStaticMarkup(
    editable ? <NoteMarkdown body={body} onToggle={() => {}} /> : <NoteMarkdown body={body} />,
  );

/** The rendered boxes: their label, whether ticked, whether a click can tick them. */
const boxes = (html: string) =>
  [...html.matchAll(/<span[^>]*role="checkbox"[^>]*>/g)].map(([tag]) => ({
    label: /aria-label="([^"]*)"/.exec(tag)?.[1],
    checked: tag.includes('aria-checked="true"'),
    disabled: tag.includes('aria-disabled="true"'),
  }));

describe("the Read view's checkboxes", () => {
  test("are numbered in the order of their lines, nested ones included", () => {
    const body = "- [ ] a\n  - [x] a.1\n- [ ] b";
    expect(boxes(render(body))).toEqual([
      { label: "a", checked: false, disabled: false },
      { label: "a.1", checked: true, disabled: false },
      { label: "b", checked: false, disabled: false },
    ]);
  });

  test("the Nth box toggles the Nth task line, past an empty placeholder", () => {
    const body = "- [ ]\n- [ ] first\n- [x] second";
    const html = render(body);
    // The placeholder is text, not a box, in the renderer as in `progress`.
    expect(html).toContain("[ ]");
    expect(boxes(html).map((b) => b.label)).toEqual(["first", "second"]);
    expect(toggleTask(body, 1)).toBe("- [ ]\n- [ ] first\n- [ ] second");
  });

  test("tick the task, not an example in a longer code fence around a shorter one", () => {
    const body = "````\n```\n- [ ] example\n````\n- [ ] real";
    expect(readNote(body).editable).toBe(true);
    expect(toggleTask(body, 0)).toBe("````\n```\n- [ ] example\n````\n- [x] real");
  });

  test("stay read-only where the renderer and progress read the body differently", () => {
    // A task in a quote renders as one, but isn't counted: the boxes can't be trusted to map.
    const body = "- [ ] counted\n\n> - [ ] quoted";
    expect(readNote(body).editable).toBe(false);
    expect(tasks(body)).toHaveLength(1);
    expect(boxes(render(body)).every((b) => b.disabled)).toBe(true);
  });

  test("a task's text is text beside its box, even where it reads like a list or a heading", () => {
    const body = "- [ ] 1. First\n- [x] 2) Second\n- [ ] # Hash\n- [ ] - dash\n- [ ] > quote";
    const html = render(body);
    expect(boxes(html).map((b) => b.label)).toEqual([
      "1. First",
      "2) Second",
      "# Hash",
      "- dash",
      "&gt; quote",
    ]);
    expect(html).not.toContain("<ol");
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("<blockquote");
    expect(html.match(/<ul/g)).toHaveLength(1);
    expect(readNote(body).editable).toBe(true);
  });

  test("a task keeps its inline formatting", () => {
    expect(render("- [ ] **bold** and *em*")).toContain("<strong");
  });

  test("without a handler, nothing can be ticked", () => {
    expect(boxes(render("- [ ] a", false))).toEqual([
      { label: "a", checked: false, disabled: true },
    ]);
  });
});

describe("rendering is a trust boundary", () => {
  const hostile = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    "<iframe src=https://evil.example></iframe>",
    "[click](javascript:alert(1))",
    "[click](JaVaScRiPt:alert(1))",
    "[click](  javascript:alert(1)  )",
    "[click](data:text/html,<script>alert(1)</script>)",
    "![x](javascript:alert(1))",
    '<a href="javascript:alert(1)">x</a>',
    "<svg onload=alert(1)>",
    "[ref]\n\n[ref]: javascript:alert(1)",
    "- [ ] <script>alert(1)</script>",
    "| a |\n|---|\n| <img src=x onerror=alert(1)> |",
    '<https://x.example/"onmouseover="alert(1)>',
    // Highlighted code is set as HTML (the renderer's highlighter hook), so it must come escaped.
    ...["ts", "sh", "zsh", "json", "toml", "python", ""].map(
      (lang) =>
        `\`\`\`${lang}\n"<script>alert(1)</script>" <img src=x onerror=alert(1)> // '"\n\`\`\``,
    ),
  ];

  // Only real tags count: hostile markup shown as text is escaped (`&lt;script&gt;`), harmless.
  const tags = (html: string) => html.match(/<[a-z][^>]*>/gi) ?? [];

  test.each(hostile)("%p: no script, no handler, no executable link", (body) => {
    for (const tag of tags(render(body))) {
      expect(tag).not.toMatch(/^<(script|iframe|img|object|embed)\b/i);
      // The only SVGs are the app's own icons.
      if (/^<svg\b/i.test(tag)) expect(tag).toContain('class="lucide');
      expect(tag).not.toMatch(/\son\w+=/i);
      expect(tag).not.toMatch(/(href|src)="\s*(javascript|data|vbscript):/i);
    }
  });

  test("raw HTML is shown as the text it is", () => {
    expect(render("<b>bold?</b>")).toContain("&lt;b&gt;bold?&lt;/b&gt;");
  });

  test("syntax the renderer doesn't know reads as plain text", () => {
    expect(render("See {{pad:thing}}.")).toContain("{{pad:thing}}");
  });

  test("a link to a note opens it here; in code it stays as written", () => {
    const linked = renderToStaticMarkup(
      <NoteMarkdown body={"See [[Launch plan|the plan]] and `[[x]]`."} onOpenLink={() => {}} />,
    );
    expect(linked).toMatch(/<button type="button"[^>]*>the plan</);
    expect(linked).toContain("<code");
    expect(linked).toContain("[[x]]");
    expect(linked).not.toContain("href");
    // Where links are only shown (a card's glimpse), there is nothing to press.
    expect(render("See [[Launch plan]].")).not.toContain("<button");
  });

  test("a link within the note is no address, which would take the place of a share link's secret", () => {
    const html = render("# Top\n[Up](#top) and a claim[^1]\n\n[^1]: Proof.");
    expect(html).toMatch(/<button[^>]*>Up<\/button>/);
    expect(html).not.toContain("href");
  });

  test("a link to a note nobody has yet looks missing, and still opens", () => {
    const html = renderToStaticMarkup(
      <NoteMarkdown
        body={"See [[Launch plan]] and [[Someday|one day]]."}
        onOpenLink={() => {}}
        missing={(target) => (target === "Someday" ? "No note yet: click to create it" : null)}
      />,
    );
    const [found, missing] = html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
    expect(found).toContain("text-primary");
    expect(found).not.toContain("No note yet");
    expect(missing).toContain("text-muted-foreground");
    expect(missing).toContain("decoration-dotted");
    expect(missing).not.toContain("text-primary");
    expect(missing).toContain("one day");
    expect(missing).toContain("No note yet: click to create it");
  });

  test("a pad-view block shows live where the Read view does, and as its text elsewhere", () => {
    const body = "Todo:\n\n```pad-view\nquery: #todo\nlayout: grid\n```\n\n- [ ] after";
    const seen: unknown[] = [];
    const live = renderToStaticMarkup(
      <NoteMarkdown
        body={body}
        renderComponent={(block) => {
          seen.push(block);
          return <section>live view</section>;
        }}
      />,
    );
    expect(seen).toEqual([
      {
        status: "ok",
        component: {
          type: "pad-view",
          version: 1,
          data: { query: "#todo", layout: "grid", limit: 10 },
        },
      },
    ]);
    expect(live).toContain("<section>live view</section>");
    expect(render(body)).toMatch(/<pre[^>]*><code>query: #todo\nlayout: grid<\/code><\/pre>/);
    // The block is code to the checklist too: the task after it is still the first.
    expect(boxes(render(body))).toEqual([{ label: "after", checked: false, disabled: false }]);
  });

  test("TOML components (pad-view v2, pad-stat, pad-row) and parse errors route through renderComponent", () => {
    const body = [
      "```pad-stat",
      'label = "Open"',
      'query = "#todo"',
      "```",
      "",
      "```pad-stat",
      'label = "Broken"',
      "query = #todo",
      "```",
    ].join("\n");
    const seen: unknown[] = [];
    const html = renderToStaticMarkup(
      <NoteMarkdown
        body={body}
        renderComponent={(block) => {
          seen.push(block);
          return block.status === "ok" ? <section>stat</section> : null;
        }}
      />,
    );
    expect(seen).toEqual([
      {
        status: "ok",
        component: { type: "pad-stat", version: 1, data: { label: "Open", query: "#todo" } },
      },
      expect.objectContaining({
        status: "error",
        name: "pad-stat",
        version: 1,
        errors: [expect.objectContaining({ kind: "toml", line: 2, unquotedHash: true })],
      }),
    ]);
    // Returning null for an error falls back to the code block (non-editors).
    expect(html).toContain("<section>stat</section>");
    expect(html).toContain("query = #todo");
  });

  test("an unknown component or a newer version stays a code block", () => {
    const seen: unknown[] = [];
    const html = renderToStaticMarkup(
      <NoteMarkdown
        body={'```pad-view v9\nquery: x\n```\n\n```pad-future\nlabel = "x"\n```'}
        renderComponent={(block) => {
          seen.push(block);
          return <section>rendered</section>;
        }}
      />,
    );
    expect(seen).toEqual([]);
    expect(html).toContain("query: x");
    expect(html).toContain("label = &quot;x&quot;");
  });

  test("addresses become links that open outside the app", () => {
    const html = render("<https://a.example/x> and https://b.example/y.");
    expect(html).toContain('href="https://a.example/x"');
    expect(html).toContain('href="https://b.example/y"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  test("an address keeps its own parentheses and drops the sentence's", () => {
    const html = render("See https://en.wikipedia.org/wiki/Foo_(bar), or (https://c.example/z).");
    expect(html).toContain('href="https://en.wikipedia.org/wiki/Foo_(bar)"');
    expect(html).toContain('href="https://c.example/z"');
  });

  test("only http(s) addresses, and not inside a word or code", () => {
    const html = render(
      "HTTPS://D.EXAMPLE/ ftp://e.example xhttps://f.example `https://g.example`",
    );
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["HTTPS://D.EXAMPLE/"]);
  });
});

describe("fenced code", () => {
  const code = (html: string) => /<code[^>]*>([\s\S]*?)<\/code>/.exec(html)?.[1] ?? "";

  test.each([
    ["ts", "const a: number = 1 // note", "th-keyword"],
    ["zsh", 'echo "$HOME"', "th-command"],
    ["sh", "ls -la # list", "th-comment"],
    ["json", '{"a": true}', "th-property"],
    ["toml", "[server]\nport = 7777", "th-heading"],
  ])("%s is highlighted", (lang, source, token) => {
    expect(code(render(`\`\`\`${lang}\n${source}\n\`\`\``))).toContain(`class="th-token ${token}"`);
  });

  test("another language, or none, is the code as it is, escaped", () => {
    expect(code(render("```python\nprint('<b>')\n```"))).toBe("print(&#39;&lt;b&gt;&#39;)");
    expect(code(render("```\n<b>x</b>\n```"))).toBe("&lt;b&gt;x&lt;/b&gt;");
  });

  test("the only markup in highlighted code is the token spans", () => {
    const html = code(render('```ts\nconst s = "<img src=x onerror=alert(1)>" // </code>\n```'));
    const tags = html.match(/<[^>]*>/g) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toMatch(/^(<span class="th-token th-[a-z-]+">|<\/span>)$/);
  });
});

describe("merge conflict blocks in Read view", () => {
  const conflicted = [
    "Intro paragraph.",
    "",
    "<<<<<<< your edit",
    "Meet at 10:00 at Rossio.",
    "=======",
    "Meet at 11:30 at Praça do Comércio.",
    ">>>>>>> saved elsewhere (maria)",
    "",
    "Closing paragraph.",
  ].join("\n");

  test("render structured conflict cards with human labels and never nested blockquotes", () => {
    const html = render(conflicted);
    expect(html).not.toContain("<blockquote");
    expect(html).toContain("Conflict 1 of 1");
    expect(html).toContain("Your edit (current)");
    expect(html).toContain("Saved elsewhere");
    expect(html).toContain("maria");
    expect(html).toContain("Meet at 10:00 at Rossio.");
    expect(html).toContain("Meet at 11:30 at Praça do Comércio.");
  });
});

describe("a tab that indents a line counts as the columns up to the next multiple of four", () => {
  test("an item nested with a tab is inside the one above it", () => {
    const { children } = readNote("- a\n\t- b\n\t\t- c").document;
    expect(children).toEqual(readNote("- a\n    - b\n        - c").document.children);
    expect(children).toHaveLength(1);
  });

  test("an example task in code indented with a tab gets no box, as it isn't a task", () => {
    const body = "- [ ] real\n\n\t```\n\t- [ ] example\n\t```";
    expect(tasks(body)).toHaveLength(1);
    expect(readNote(body).editable).toBe(true);
  });

  test("the tabs of the code itself stay, at the start of a line too", () => {
    const code = (body: string) => /"value":"(all[^"]*)"/.exec(JSON.stringify(readNote(body)))?.[1];
    expect(code("```\nall:\n\techo\n```")).toBe(String.raw`all:\n\techo`);
    expect(code("- a\n\n\t```\n\tall:\n\t\techo\ta\n\t```")).toBe(String.raw`all:\n\techo\ta`);
    expect(code("- ```\n  all:\n  \techo\n  ```")).toBe(String.raw`all:\n\techo`);
  });

  test("an item far in, with nothing above it, is still one, with what is in it", () => {
    const body = "Plan\n\n\t\t\t- [ ] a\n\n\t\t\t\t```\n\t\t\t\tcode\n\t\t\t\t```\n\t\t\t- [ ] b";
    const { document, editable } = readNote(body);
    expect(editable).toBe(true);
    expect(document.children).toHaveLength(2);
    expect(JSON.stringify(document)).toContain('"value":"code"');
    expect(readNote("- [ ] a\n\t\t\t- [ ] b").editable).toBe(true);
  });

  test("code that starts on the line that ends another keeps its own indent", () => {
    const body = "- ```\n  one\n-\t```\n\ttwo\n\t```";
    expect(JSON.stringify(readNote(body).document)).toContain('"value":"two"');
  });

  test("what is under a marker with a tab after it is in its item, with spaces or a tab", () => {
    for (const under of ["   - [ ] b", "\t- [ ] b"]) {
      const { document, editable } = readNote(`1.\t[ ] a\n${under}\n2.\t[ ] c`);
      expect(document.children).toMatchObject([{ type: "list", items: [{}, {}] }]);
      expect(editable).toBe(true);
    }
    expect(JSON.stringify(readNote("-\t```\n\tone\n\t```").document)).toContain('"value":"one"');
  });

  test("a footnote goes on past a line that has only its indent", () => {
    const { children } = readNote("a[^1]\n\n[^1]: first\n\t\n\tsecond").document;
    expect(children.map(({ type }) => type)).toEqual(["paragraph", "footnotes"]);
    const code = "[^1]:\t```\n\tone\n\t\n\t- [ ] two\n\t```";
    expect(tasks(code)).toEqual([]);
    expect(JSON.stringify(readNote(`a[^1]\n\n${code}`).document)).toContain(
      String.raw`"value":"one\n\n- [ ] two"`,
    );
  });

  test("footnotes and links defined below code that opens beside a marker are still found", () => {
    for (const marker of ["-", "1."]) {
      const code = `${marker}\t\`\`\`\n\tone\n\t\`\`\``;
      const { children } = readNote(
        `${code}\n\nsee[^1] and [x][r]\n\n[r]: https://e.com\n[^1]: foot`,
      ).document;
      expect(children.map(({ type }) => type)).toEqual(["list", "paragraph", "footnotes"]);
      expect(JSON.stringify(children)).toContain('"value":"one"');
    }
  });

  test("a task beside a marker that comes after another isn't in the code that one holds", () => {
    expect(readNote("-\t- ```\n\t- [ ] t").editable).toBe(true);
    const [list] = readNote("-\t- a\n\t- b").document.children;
    expect(list).toMatchObject({ items: [{ children: [{ type: "list", items: [{}, {}] }] }] });
  });

  test("code that opens beside a marker keeps each of its lines as written", () => {
    const code = (text: string) => {
      const [list] = readNote(text).document.children;
      return list?.type === "list" ? list.items[0]!.children : [];
    };
    const yaml = "[section]: value\n[^1]: b";
    expect(code(`1.\t\`\`\`yaml\n${yaml.replace(/^/gm, "\t")}\n\t\`\`\``)).toMatchObject([
      { type: "code", value: yaml },
    ]);
    expect(code("-\t```\n\t\t```\n\t- [ ] # x\n\t```")).toMatchObject([
      { type: "code", value: "\t```\n- [ ] # x" },
    ]);
    expect(
      JSON.stringify(readNote("-\t- ```\n\t```\n\t\t```\n\t- [ ] # x").document.children),
    ).not.toContain(String.raw`\\`);
    const inner = "-\t````md\n\t```\n\tx\n\t````\n\nsee[^1]\n\n[^1]: foot";
    expect(readNote(inner).document.children.at(-1)?.type).toBe("footnotes");
  });

  test("a line that only looks like a definition further out is still shown", () => {
    for (const body of ["-\t- a\n\n\t[b]: c", "-\t- ```\n\t[b]: c"])
      expect(JSON.stringify(readNote(body).document.children)).toContain("[b]: c");
  });

  test("another kind of space before a line isn't counted twice", () => {
    expect(readNote("\uFEFF# Title\n\n- a\n\t- b").document.children[0]?.type).toBe("heading");
    const spaces = "\u00A0".repeat(5);
    expect(readNote(`${spaces}- [ ] a\n\n\ttext`).editable).toBe(true);
  });

  // Once this one fails, the parser counts tabs by itself: see which tests fail without
  // `tabsAsSpaces`, and keep only what they need of it.
  // https://github.com/TanStack/markdown/issues/58
  test.failing("the parser counts it without help", () => {
    expect(parseMarkdown("- a\n\t- b").children).toHaveLength(1);
  });
});

describe("code that opens beside a list marker", () => {
  test("keeps the lines that look like a definition, with spaces or tabs", () => {
    const text = "[section]: value\n[^1]: note\n~~~\nend";
    for (const [marker, indent] of [
      ["1. ", "   "],
      ["- ", "  "],
      ["-\t", "\t"],
      ["- - ", "    "],
    ]) {
      const lines = `${text}\n\`\`\``.replace(/^/gm, indent!);
      const { document } = readNote(`${marker}\`\`\`yaml\n${lines}`);
      expect(JSON.stringify(document.children)).toContain(JSON.stringify(text));
    }
  });

  test("keeps them below a line of code that is further out than its item", () => {
    for (const body of ["- ````md\n  ```yaml\n  a: 1\nb: 2\n  [section]: value\n  ```\n  ````"])
      expect(JSON.stringify(readNote(body).document.children)).toContain("[section]: value");
  });

  test("doesn't hide the links and footnotes defined below it", () => {
    for (const code of ["- ```\n  x\n  ```", "- ````md\n  ```\n  ````", "1. ~~~\n   ```\n   ~~~"]) {
      const { children } = readNote(
        `${code}\n\nsee [r][] and[^1]\n\n[r]: https://e.com\n[^1]: foot`,
      ).document;
      expect(children.map(({ type }) => type)).toEqual(["list", "paragraph", "footnotes"]);
      expect(JSON.stringify(children[1])).toContain("https://e.com");
    }
  });

  test("nor those of a note with Windows line endings, or right below code left open", () => {
    const below = "\n\n[r][]\n\n[r]: https://e.com";
    for (const body of [
      `- \`\`\`\n  [a]: b\n  \`\`\`${below}`.replaceAll("\n", "\r\n"),
      "[r][]\n\n- ```\n  x\n[r]: https://e.com",
      "[r][]\n\n- [ ] ```\n  x\n[r]: https://e.com",
    ]) {
      const { children } = readNote(body).document;
      expect(JSON.stringify(children)).toContain('"href":"https://e.com"');
    }
  });

  test("nor those below a block that an item above it left open", () => {
    for (const code of [
      "- a\n  ```\n  code\n\n- ```\n  y\n  ```",
      "- a\n  ```\n  code\n- ````md\n  ```\n  [a]: b\n  ````",
      "- ```\n  ```\n  ```",
      "- a\n  ```\n  code",
      "- ```\n  y\n  ```\n- b\n  ```\n  z",
    ]) {
      const { children } = readNote(`${code}\n\n[r][]\n\n[r]: https://e.com`).document;
      expect(JSON.stringify(children.at(-1))).toContain("https://e.com");
    }
  });

  test("doesn't take in the text below it when a footnote is right above its end", () => {
    const { children } = readNote("see[^n]\n\n- ```\n  x\n[^n]: q\n  ```\n  after\n\nend").document;
    expect(JSON.stringify(children[1])).toContain('{"type":"text","value":"after"}');
  });

  test("isn't taken for one where a byte order mark or a table is", () => {
    const types = (body: string) => readNote(body).document.children.map(({ type }) => type);
    expect(types("\uFEFF```js\nx\n```\n\n# After")).toEqual(["code", "heading"]);
    expect(types("- a\n  ```\n\u00a0```\n  x")).toEqual(["list"]);
    const table = "| a | b |\n| - | - |\n| 1 | 2 |";
    expect(types(`- \`\`\`\n${table}\n  \`\`\`\nx`)).toEqual(["list", "table", "code"]);
    expect(types(`- a\n  \`\`\`\n  x\n${table}\n\n# After`)).toEqual(["list", "table", "heading"]);
  });

  test("leaves as written a block on a line of its own, which the parser does see", () => {
    const body = "- \n  ```\n[^1]: x\n- b\n---\n```\n> text\n  ````\n- ";
    expect(asPageReads(body).text).toBe(body);
  });

  test("ends with its item as before, with a closing fence or without", () => {
    const [list] = readNote("- a\n  ```\n    in\n  out\n\n- b").document.children;
    expect(list).toMatchObject({ items: [{ children: [{}, { value: "  in\nout" }] }, {}] });
  });

  // Once this one fails, the parser sees such a fence open: `hideCode` can go, and this with it.
  // https://github.com/TanStack/markdown/issues/60
  test.failing("is seen by the parser without help", () => {
    const [list] = parseMarkdown("- ```\n  [a]: b\n  ```").children;
    expect(JSON.stringify(list)).toContain("[a]: b");
  });
});
