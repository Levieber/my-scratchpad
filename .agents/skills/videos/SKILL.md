---
name: videos
description: Record PWA interaction videos or extract PNG frames from videos (.mov, .mp4, .webm) for visual inspection and bug diagnosis. Use when recording scrolling, animations, or multi-step UI flows, or when inspecting a user-recorded bug video.
---

# Videos

Capture PWA interaction clips and inspect existing videos via `scripts/videos.ts` (uses system Chrome via `playwright-core` and `ffmpeg`/`ffprobe` pinned in `mise.toml`; never touches a real scratchpad). For static screenshots, PR asset uploads, and the README gallery, load the `screenshots` skill.

## Setup

`ffmpeg` and `ffprobe` are pinned in `mise.toml`. If either command is missing, install all repo tools once from the repository root:

```sh
mise install
```

## 1. Inspect a recorded video (e.g. a bug report)

Extract evenly spaced PNG frames into a scratch folder or `dist/` (**never commit extracted frames**):

```sh
bun run videos frames <video> <out-dir> --fps 1 --width 1280
```

- Options: `--fps N` (default `1`), `--start S` (seconds or `HH:MM:SS`), `--duration S`, `--width W` (scales width keeping aspect ratio and even height).
- On WSL, convert Windows paths (`C:\Users\...`) to `/mnt/c/Users/...`.
- The command prints codec, resolution, duration, and FPS to stderr, and each written `frame-*.png` path to stdout.
- **Inspect frames visually** (`read_file`): start coarse (`--fps 0.5` or `1`), locate the moment of interest, then zoom in with `--start`, `--duration`, and a higher `--fps` (e.g. `4` or `5`).

## 2. Record a PWA flow

Create a temporary `.ts` module whose default export is a `VideoScenario` (`scripts/videos.ts`) — **never commit a temporary scenario**. It needs no imports:

```ts
export default {
  // Through the API, as `human` unless an author is given. Returns what the clips need.
  async seed(api) {
    const note = await api("POST", "/api/notes", {
      body: "# Long note\n\n" + Array.from({ length: 40 }, (_, i) => `- Item ${i + 1}`).join("\n"),
    });
    return { id: note.id };
  },
  clips: ({ id }) => [
    {
      name: "editor-scroll",
      path: `/?note=${id}`,
      width: 1280,
      height: 800,
      async act(page) {
        await page.getByText("Item 1").waitFor();
        await page.mouse.wheel(0, 600);
        await page.waitForTimeout(300);
      },
    },
  ],
};
```

- Clip fields: `name`, `path` (string or function resolved after an earlier `before`), optional `width`/`height` (default `1280×800`), `dark`, `before(api)`, `act(page)`.
- Use realistic made-up notes (**never real user data**).

Run the recording (add `--frames` to also write `<out-dir>/<name>-frames/frame-*.png` for visual verification):

```sh
bun run videos record <scenario.ts> <out-dir> --frames --fps 2
```

- Each clip is transcoded from Playwright's `.webm` to portable H.264 `.mp4` (`yuv420p`, `+faststart`, even dimensions).
- **Visually inspect extracted frames** before citing or sharing a clip to verify the interaction captured what you intended.
- **Share a clip in a PR:** show it in a report (`![what it shows](./clip.mp4)`) and publish that with `bun run pr:artifact` ([screenshots](../screenshots/SKILL.md)). `bun run upload:images` takes `.png` only: for an issue, upload key extracted frames, or ask the user to attach the clip.
