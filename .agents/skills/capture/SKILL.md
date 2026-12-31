---
name: capture
description: Show a screen of the web app in pictures or a video, and see what is in a video someone recorded. Use when a change to a screen needs screenshots or a before and after, to prove that scrolling, dragging or an animation works, to look at a screen without opening a browser, to put images in a pull request, an issue or the README, and when given a .mov, .mp4 or .webm of a bug.
---

# Show a screen

A picture is evidence: someone decides from it without running the app. So it shows what changed, with made-up notes, and you have opened it before anyone else does.

**Given a video of a bug?** Go to "Look into a video".

## 1. Choose what proves it

Write one sentence for each picture before you take any: "this shows that…".

- **How something looks:** a picture. For a change, the same screen before and after, with the same notes and size.
- **Scrolling, a height, a sticky header, a table, a board, or a dialog with much in it:** pictures with `scrollbars: true`, at a computer's size. Put in enough to scroll, and take it at the top, in the middle and at the end. Scrollbars are left out otherwise, and a second one, or one in the wrong place, is then missed. A phone draws its own over the page, so leave the option out there.
- **Movement, dragging, or several steps:** a video. One picture of the end doesn't show how it got there.
- **States:** those the change touches, such as empty, full, failed, or seen by someone who isn't the owner.

The sizes are in `checklists/screens.toml`: a phone and a computer at least, for each state the change touches, and dark too when a color changes. When the change is to anything that shows more as the app is used, such as a list, a toolbar, a header or the navigation, run `bun run screenshots:busy` as well. It takes every page with a year of use in it, into `dist/busy-screenshots/`; with names, as in `bun run screenshots:busy files trash`, only the pictures that start with one of them. `--notes=2000` and `--each=400` make it busier, with the same workspace `bun run measure` times. A new page goes in its list with data and a picture, or with the reason it has none.

## 2. Take them

Write a scenario in `dist/` or outside the repository, and never commit it. It starts a server of its own with nothing in it, so no real note can be in the picture. **Make up every name, note and token.**

```ts
export default {
  async seed(api) {
    const items = Array.from({ length: 60 }, (_, i) => `- Item ${i + 1}`).join("\n");
    const note = await api("POST", "/api/notes", { body: `# Packing list\n\n${items}` });
    // Written by an agent, not by the person.
    await api("POST", "/api/notes", { body: "# Trip" }, "claude-code");
    return { id: note.id };
  },
  shots: ({ id }) => [
    {
      name: "note-top",
      path: `/?note=${id}`,
      scrollbars: true,
      act: (page) => page.getByText("Item 1", { exact: true }).waitFor(),
    },
    {
      name: "note-end",
      path: `/?note=${id}`,
      scrollbars: true,
      act: (page) => page.getByText("Item 60", { exact: true }).scrollIntoViewIfNeeded(),
    },
    {
      name: "note-phone-dark",
      path: `/?note=${id}`,
      width: 390,
      height: 844,
      dark: true,
      act: (page) => page.getByText("Item 1", { exact: true }).waitFor(),
    },
  ],
};
```

```sh
bun scripts/screenshots.ts <scenario.ts> <out-dir>
```

- **`act` waits for what the picture is about,** by its text or its role and name. A picture taken too early shows a screen that is still loading, and looks like a bug.
- **The other fields** are described in `scripts/screenshots.ts`, at `Shot` and `Scenario`: signing in, a step through the API before one picture, a fixed date, a sharper or a lighter picture.
- **For before and after,** take the "before" first, before you change anything, and run the same scenario again at the end, into another folder. Changed it already? Run the scenario in a worktree of what the change starts from (`git worktree add --detach .worktrees/before origin/main`, or the branch below in a stack, then `bun install` there), and remove that worktree when you are done. Never draw the "before" from memory.

**A video** has `clips` in place of `shots`, and `act` does what a person would:

```ts
export default {
  async seed(api) {
    const items = Array.from({ length: 60 }, (_, i) => `- Item ${i + 1}`).join("\n");
    return { id: (await api("POST", "/api/notes", { body: `# Packing list\n\n${items}` })).id };
  },
  clips: ({ id }) => [
    {
      name: "note-scrolls",
      path: `/?note=${id}`,
      scrollbars: true,
      async act(page) {
        await page.getByText("Item 1", { exact: true }).hover();
        for (let step = 0; step < 10; step++) {
          await page.mouse.wheel(0, 120);
          await page.waitForTimeout(100);
        }
      },
    },
  ],
};
```

```sh
bun run videos record <scenario.ts> <out-dir> --frames --fps 4
```

It writes an `.mp4`, and with `--frames` a folder of pictures from it. Move in small steps with a short wait between them, or the eye can't follow. Here a wait is part of what is shown, and isn't there to let the page load. `ffmpeg` is missing? `mise install` brings it.

## 3. Open every one

**Open each picture, and the frames of each video, before you name it to anyone.** The command ending well doesn't mean that the picture shows the right thing.

1. **Is your sentence true in it?** Say what you see, not what you expected.
2. **Is it finished?** Nothing is loading, half open or drawn as hovered by accident.
3. **Is there a moment when it isn't true?** What floats or sticks covers what passes under it, so stop where a full line is there, not only at the end. In a video, look at the frames in between.
4. **Is something else wrong?** Look for text that is cut, things on top of each other, and two scrollbars. Report what was there before your change, and don't fix it in the same change.

Take it again when one of these fails. Use a new folder for each run, since what an earlier one left stays there and looks new.

## 4. Show it

**Two to four pictures decide it.** Show those, before and after first, each with a line that says what to look at. Say how many others there are, and in which folder. Say what you didn't take: a size, a theme, a state.

**One of them is the worst you saw,** such as a button over the end of a line, and its line says so.

Share only when asked to, or as a part of opening a pull request or an issue. The repository's readers see it, and what was once public can't be taken back, so look for a real name, note or token once more.

- **A pull request:** write a Markdown file in `dist/` or outside the repository that shows them, a video too (`![what it shows](./note-top.png)`), and run `bun run pr:artifact <pr> <file.md>`. The description's `## Screenshots` links to it. After a push that changes the screen, take them again and publish under the same file name. When it can't be published, `bun run upload:images <png>...` prints lines to paste there instead.
- **A report, a diagram or a page in a pull request:** write it as `.md` or `.html` in `dist/`, with made-up data only, and publish it with the same `bun run pr:artifact <pr> <file>`. The description links to it and still stands alone. An `.html` has everything inside, and reads well in both themes and on a phone. After a push that changes what it shows, publish under the same name again. The command needs `gh extension install github/gh-pr-artifact` once.
- **An issue:** `bun run upload:images --issue <n> <png>...` prints the lines to paste. It replaces all the pictures of that issue, so name every one each time. It takes no video: use its frames.
- **The README:** `bun run build:screenshots` takes its pictures again and writes only those that look different. Open each one it names, and check that its `alt` in `README.md` is still true. This goes in a pull request of its own, just before a release, so that they match the version people get.

## Look into a video

1. **Get the file.** Under WSL, `C:\Users\…` is `/mnt/c/Users/…`. It is someone's own screen: keep the video and its frames out of the repository, and leave their notes out of what you write.
2. **Go through all of it, coarsely:**

   ```sh
   bun run videos frames <video> <out-dir> --fps 1 --width 1280
   ```

   It prints how long the video is, and the path of each frame. Frame `n` is about `(n - 1) / fps` seconds after the start.

3. **Put them in one picture and open that,** which shows a change better than one frame at a time. `tile` is columns by rows, so make as many as the frames need:

   ```sh
   ffmpeg -v error -y -i <out-dir>/frame-%03d.png -vf "scale=640:-2,tile=3x5" -frames:v 1 <out-dir>/sheet.png
   ```

   Then open, at their full size, the last frame that is right and the first that is wrong. All of them look right? It fell between two frames: look closer at each moment when the person did something.

4. **Look closer there,** in a new folder. What flashes or jumps may last less than a tenth of a second:

   ```sh
   bun run videos frames <video> <new-out-dir> --start 3 --duration 2 --fps 15
   ```

   Then compare the frame before it all with the one after: what comes back may not be where it was.

5. **Say what happens, with its time:** what the person did, what they saw, and what should have been there. Keep what you see apart from what you think causes it. When a part isn't in the video, such as a key they pressed, say so.
6. **Asked for the cause or a fix?** Load `ship-change` and start at "Find the cause": the video shows the symptom, and the bug still has to be repeated here.
