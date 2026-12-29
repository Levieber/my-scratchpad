import { describe, expect, test } from "bun:test";

import { frontMatterLines, progress, tabsAsSpaces, tasks } from "@/modules/notes/domain/checklist";

describe("progress", () => {
  test("counts ticked and total checkboxes in any list style", () => {
    const body =
      "- [x] one\n* [ ] two\n  - [X] nested\n1. [ ] numbered\nplain line\n- [] not a box";
    expect(progress(body)).toEqual({ done: 2, total: 4 });
  });

  test("ignores empty placeholder checkboxes", () => {
    expect(progress("- [ ] \n- [x]\n- [ ] real")).toEqual({ done: 0, total: 1 });
  });

  test("ignores checkboxes inside code fences", () => {
    expect(progress("- [ ] real\n```md\n- [x] example\n```")).toEqual({ done: 0, total: 1 });
  });

  test("counts them with Windows line endings too", () => {
    expect(progress("- [ ] one\r\n- [x] two\r\n- [ ]\r\n- [ ] three")).toEqual({
      done: 1,
      total: 3,
    });
  });

  test("a note without checkboxes has none", () => {
    expect(progress("just text")).toEqual({ done: 0, total: 0 });
  });
});

describe("tasks", () => {
  test("each task's line, in order, skipping fences and empty placeholders", () => {
    const body = "# Plan\n- [ ]\n- [x] one\n```\n- [ ] example\n```\n  - [ ] two";
    expect(tasks(body)).toEqual([
      { line: 2, done: true },
      { line: 6, done: false },
    ]);
  });

  // The page skips what a note starts with between two `---`, so a box there would shift the rest.
  describe("front matter is not read", () => {
    const lines = (body: string) => tasks(body).map((t) => t.line);

    test("a fence in it hides no task below", () => {
      expect(lines("---\ncmd: |\n  ```\n---\n- [ ] real")).toEqual([4]);
      expect(lines("\uFEFF---\r\n```\r\n---\r\n- [ ] real")).toEqual([3]);
    });

    test("no lines have none", () => {
      expect(frontMatterLines([])).toBe(0);
    });

    test("a checkbox in it is no task", () => {
      expect(lines("---\n- [ ] fake\n---\n- [ ] real")).toEqual([3]);
    });

    test("its tabs stay, since one before a rule keeps it from ending there", () => {
      expect(tabsAsSpaces("---\n\t---\n---\n-\ta")).toBe("---\n\t---\n---\n- a");
    });

    test("without a second rule, below another line or beside a space, a rule starts none", () => {
      expect(lines("---\n- [ ] real")).toEqual([1]);
      expect(lines("\n---\n- [ ] real\n---")).toEqual([2]);
      expect(lines("--- \n- [ ] real\n---")).toEqual([1]);
    });
  });

  // The Read view maps its Nth rendered box to the Nth of these, so a fence must close where
  // CommonMark closes it, or a click edits a line inside a code block.
  describe("fences close as CommonMark closes them", () => {
    const lines = (body: string) => tasks(body).map((t) => t.line);

    test("a longer fence holds a shorter one", () => {
      expect(lines("````\n```\n- [ ] fake\n````\n- [ ] real")).toEqual([4]);
    });

    test("a tilde fence is a fence, and a backtick fence inside it is only text", () => {
      expect(lines("~~~\n```\n- [ ] fake\n~~~\n- [ ] real")).toEqual([4]);
    });

    test("only the same character closes, with no text after it", () => {
      expect(lines("```\n~~~\n- [ ] fake\n``` ts\n- [ ] still fake\n```\n- [ ] real")).toEqual([6]);
    });

    test("a fence left open runs to the end of the body", () => {
      expect(lines("- [ ] real\n```\n- [ ] fake")).toEqual([0]);
    });

    test("a fence inside a list item or an indented fence still counts", () => {
      expect(lines("- item\n  ```\n  - [ ] fake\n  ```\n- [ ] real")).toEqual([4]);
    });

    test("backticks indented by four spaces or more are text, and hide no task below them", () => {
      const body = "- [x] one\n\ntext\n    ```\n\n- [ ] two\n- [ ] three";
      expect(lines(body)).toEqual([0, 5, 6]);
      expect(progress(body)).toEqual({ done: 1, total: 3 });
      expect(lines("```\n    ```\n- [ ] fake\n```\n- [ ] real")).toEqual([4]);
    });

    test("inside a list they are counted from the item's text, with spaces or a tab", () => {
      expect(lines("1. step\n    ```\n    - [ ] fake\n    ```\n- [ ] real")).toEqual([4]);
      expect(lines("- a\n  - b\n\n    ```\n    - [ ] fake\n    ```\n- [ ] real")).toEqual([6]);
      expect(lines("- a\n\t```\n\t- [ ] fake\n\t```\n- [ ] real")).toEqual([4]);
      expect(lines("- a\n\ntext\n    ```\n- [ ] real")).toEqual([4]);
    });

    test("what holds the fence is found however it is written", () => {
      const held = (above: string, by: number) => {
        const code = ["```", "- [ ] fake", "```"].map((text) => " ".repeat(by) + text);
        return lines([above, ...code, "- [ ] real"].join("\n"));
      };
      expect(held("10. step", 4)).toEqual([4]);
      expect(held("10.", 4)).toEqual([4]);
      expect(held("- - - a", 6)).toEqual([4]);
      expect(held("[^1]: note", 4)).toEqual([4]);
      expect(lines("10.\r\n    ```\r\n    - [ ] fake\r\n    ```\r\n- [ ] real")).toEqual([4]);
    });

    test("a definition is apart from the lines around it, and a footnote may start with code", () => {
      const step = "10. ten\n    ```\n    - [ ] fake\n    ```\n- [ ] real";
      expect(lines(`[r]: https://example.com\n${step}`)).toEqual([5]);
      expect(lines(`[^1]: note\n${step}`)).toEqual([5]);
      expect(lines("[^1]: note\n    ```\n2. two\n   ```\n- [ ] real")).toEqual([4]);
      expect(lines("[^1]: ```\n    - [ ] fake\n    ```\n- [ ] real")).toEqual([3]);
      const inItem = " ".repeat(8);
      expect(
        lines(`[^1]: 10. a\n${inItem}\`\`\`\n${inItem}- [ ] fake\n${inItem}\`\`\`\n- [ ] real`),
      ).toEqual([4]);
    });

    test("a rule, or a number inside a paragraph, is no item for a fence to end with", () => {
      expect(lines("* * *\n  ```\n- [ ] fake\n  ```\n- [ ] real")).toEqual([4]);
      expect(lines("in\n2024. Then\n   ```\n- [ ] fake\n   ```\n- [ ] real")).toEqual([5]);
    });

    test("a fence may open beside the item's marker, and ends with its item", () => {
      expect(lines("- ```\n  - [ ] fake\n  ```\n- [ ] real")).toEqual([3]);
      expect(lines("- item\n  ```\n  - [ ] fake\n- [ ] real")).toEqual([3]);
    });
  });
});

test("counting the tasks of a long note below a deep list doesn't hold the server up", () => {
  const deep = Array.from({ length: 115 }, (_, i) => " ".repeat(i * 128) + "- ".repeat(64) + "a");
  const start = performance.now();
  tasks(`${deep.join("\n")}\n${"x\n".repeat(400_000)}`);
  expect(performance.now() - start).toBeLessThan(2000);
});
