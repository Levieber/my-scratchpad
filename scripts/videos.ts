#!/usr/bin/env bun
// Video capture and frame inspection for the PWA (.agents/skills/capture/SKILL.md):
//
//   bun run videos record <scenario.ts> <out-dir> [--frames] [--fps N]
//   bun run videos frames <video> <out-dir> [--fps N] [--start S] [--duration S] [--width W]
//
// `record` mirrors `scripts/screenshots.ts`: notes seeded through the API on an in-memory server,
// flows recorded in system Chrome via playwright-core (`recordVideo`), then transcoded to H.264
// MP4 with `ffmpeg` (pinned in mise.toml). `frames` probes metadata with `ffprobe` and extracts
// PNG frames so any video — a recorded clip or a bug report `.mov` — can be inspected visually.
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { type Api, apiOn, testServer } from "@test/support";
import type { BrowserContext, Page } from "playwright-core";

import { captureBrowsers } from "./capture-browser";

export type Clip = {
  /** Output filename without `.mp4`. */
  name: string;
  /** Address to open, such as `/` or `/?note=<id>`; a function when resolved after an earlier `before`. */
  path: string | (() => string);
  /** Viewport and recording dimensions in CSS pixels; 1280×800 by default. */
  width?: number;
  height?: number;
  /** The device's dark theme, as the app follows it. */
  dark?: boolean;
  /**
   * Draws the scrollbars, which are left out by default. For a computer's sizes: a phone draws its
   * own over the page, where they take no room.
   */
  scrollbars?: boolean;
  /** Done through the API before the page opens. */
  before?: (api: Api) => Promise<void>;
  /** Interactions to record once the page has loaded. */
  act?: (page: Page) => Promise<void>;
};

export type VideoScenario<S = unknown> = {
  /** Writes the notes the clips show; what it returns is handed to `clips`. */
  seed?: (api: Api) => Promise<S>;
  clips: Clip[] | ((seeded: S) => Clip[]);
  /** Run the server in development mode (auto-enabled when any static clip path starts with `/_dev`). */
  dev?: boolean;
};

export type FrameOptions = {
  /** Frames per second to extract (default 1). */
  fps?: number | undefined;
  /** Start timestamp in seconds or `HH:MM:SS`. */
  start?: string | undefined;
  /** Duration in seconds or `HH:MM:SS`. */
  duration?: string | undefined;
  /** Scale output width while preserving aspect ratio (height stays even). */
  width?: number | undefined;
};

export type VideoProbe = {
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: string | null;
  duration: number | null;
};

function requireBinary(name: "ffmpeg" | "ffprobe"): string {
  const found = Bun.which(name);
  if (!found) {
    throw new Error(
      `No ${name} found: run \`mise install\` in the repo root (pinned in mise.toml).`,
    );
  }
  return found;
}

function runTool(name: "ffmpeg" | "ffprobe", args: string[]): string {
  const bin = requireBinary(name);
  const run = Bun.spawnSync([bin, ...args]);
  if (run.exitCode !== 0) {
    throw new Error(`${name} failed (${run.exitCode}): ${run.stderr.toString().trim()}`);
  }
  return run.stdout.toString();
}

/** Builds `ffmpeg` arguments for transcoding a Playwright `.webm` into a portable H.264 `.mp4`. */
export function buildTranscodeArgs(input: string, output: string): string[] {
  return [
    "-y",
    "-v",
    "error",
    "-i",
    input,
    // libx264 + yuv420p requires even dimensions; truncating avoids failures on odd viewports.
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
    output,
  ];
}

/** Builds `ffmpeg` arguments for extracting evenly spaced PNG frames into `outDir`. */
export function buildFrameArgs(
  input: string,
  outDir: string,
  options: FrameOptions = {},
): string[] {
  const fps = options.fps ?? 1;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error(`Invalid fps: ${fps}`);
  const filters = [`fps=${fps}`];
  if (options.width !== undefined) {
    if (!Number.isInteger(options.width) || options.width <= 0) {
      throw new Error(`Invalid width: ${options.width}`);
    }
    filters.push(`scale=${options.width}:-2`);
  }
  return [
    "-y",
    "-v",
    "error",
    ...(options.start ? ["-ss", options.start] : []),
    "-i",
    input,
    ...(options.duration ? ["-t", options.duration] : []),
    "-vf",
    filters.join(","),
    join(outDir, "frame-%03d.png"),
  ];
}

/** Reads stream metadata from `input` via `ffprobe`. */
export function probeVideo(input: string): VideoProbe {
  const raw = runTool("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,width,height,r_frame_rate:format=duration",
    "-of",
    "json",
    input,
  ]);
  const parsed = JSON.parse(raw) as {
    streams?: { codec_name?: string; width?: number; height?: number; r_frame_rate?: string }[];
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  const duration = parsed.format?.duration ? Number(parsed.format.duration) : null;
  return {
    codec: stream?.codec_name ?? null,
    width: stream?.width ?? null,
    height: stream?.height ?? null,
    fps: stream?.r_frame_rate ?? null,
    duration: duration !== null && Number.isFinite(duration) ? duration : null,
  };
}

/** Probes `input` and writes PNG frames into `outDir`; returns metadata and sorted frame paths. */
export function extractFrames(
  input: string,
  outDir: string,
  options: FrameOptions = {},
): { probe: VideoProbe; files: string[] } {
  const resolvedInput = resolve(input);
  const resolvedOut = resolve(outDir);
  mkdirSync(resolvedOut, { recursive: true });
  const probe = probeVideo(resolvedInput);
  runTool("ffmpeg", buildFrameArgs(resolvedInput, resolvedOut, options));
  const files = readdirSync(resolvedOut)
    .filter((f) => /^frame-\d+\.png$/.test(f))
    .toSorted()
    .map((f) => join(resolvedOut, f));
  return { probe, files };
}

const needsDev = <S>(scenario: VideoScenario<S>) =>
  Boolean(scenario.dev) ||
  (Array.isArray(scenario.clips) &&
    scenario.clips.some(
      (c) => typeof c.path === "string" && (c.path === "/_dev" || c.path.startsWith("/_dev/")),
    ));

/** Records every clip in `scenario` as `<out>/<name>.mp4` (and optional PNG frames). */
export async function record<S>(
  scenario: VideoScenario<S>,
  out: string,
  options: { frames?: boolean; fps?: number } = {},
): Promise<string[]> {
  requireBinary("ffmpeg");
  const chrome = captureBrowsers();
  mkdirSync(out, { recursive: true });
  const server = await testServer({ development: needsDev(scenario) });
  const api = apiOn(server.url);
  const written: string[] = [];
  const tempRoot = mkdtempSync(join(tmpdir(), "pad-videos-"));
  try {
    const seeded = (await scenario.seed?.(api)) as S;
    const clips = typeof scenario.clips === "function" ? scenario.clips(seeded) : scenario.clips;
    for (const clip of clips) {
      await clip.before?.(api);
      const width = clip.width ?? 1280;
      const height = clip.height ?? 800;
      const clipTmp = mkdtempSync(join(tempRoot, "clip-"));
      let context: BrowserContext | undefined;
      let rawVideo: string | null = null;
      try {
        const browser = await chrome.browser(clip.scrollbars);
        context = await browser.newContext({
          locale: "en-US",
          baseURL: server.url.href,
          viewport: { width, height },
          colorScheme: clip.dark ? "dark" : "light",
          serviceWorkers: "block",
          recordVideo: { dir: clipTmp, size: { width, height } },
        });
        const page = await context.newPage();
        const video = page.video();
        await page.goto(typeof clip.path === "function" ? clip.path() : clip.path);
        await page.evaluate(() => document.fonts.ready);
        await clip.act?.(page);
        await page.waitForTimeout(300);
        // Closing the context flushes the WebM file before reading its path.
        await context.close();
        context = undefined;
        rawVideo = video ? await video.path() : null;
      } finally {
        await context?.close();
      }
      if (!rawVideo) throw new Error(`Playwright did not save a video for clip "${clip.name}".`);
      const file = resolve(out, `${clip.name}.mp4`);
      runTool("ffmpeg", buildTranscodeArgs(rawVideo, file));
      written.push(file);
      if (options.frames) {
        extractFrames(file, resolve(out, `${clip.name}-frames`), { fps: options.fps ?? 1 });
      }
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
    await chrome.close();
    await server.stop();
  }
  return written;
}

export type CliCommand =
  | { kind: "record"; scenario: string; out: string; frames: boolean; fps?: number | undefined }
  | { kind: "frames"; input: string; out: string; options: FrameOptions };

/** Parses CLI arguments for `scripts/videos.ts`; returns null when invalid. */
export function parseArgs(argv: string[]): CliCommand | null {
  const [sub, ...rest] = argv;
  if (sub === "record") {
    const positional: string[] = [];
    let frames = false;
    let fps: number | undefined;
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!;
      if (arg === "--frames") frames = true;
      else if (arg === "--fps" && rest[i + 1]) fps = Number(rest[++i]);
      else if (arg.startsWith("-")) return null;
      else positional.push(arg);
    }
    const [scenario, out] = positional;
    return scenario && out ? { kind: "record", scenario, out, frames, fps } : null;
  }
  if (sub === "frames") {
    const positional: string[] = [];
    const options: FrameOptions = {};
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!;
      if (arg === "--fps" && rest[i + 1]) options.fps = Number(rest[++i]);
      else if (arg === "--start" && rest[i + 1]) options.start = rest[++i];
      else if (arg === "--duration" && rest[i + 1]) options.duration = rest[++i];
      else if (arg === "--width" && rest[i + 1]) options.width = Number(rest[++i]);
      else if (arg.startsWith("-")) return null;
      else positional.push(arg);
    }
    const [input, out] = positional;
    return input && out ? { kind: "frames", input, out, options } : null;
  }
  return null;
}

const USAGE = [
  "Usage:",
  "  bun run videos record <scenario.ts> <out-dir> [--frames] [--fps N]",
  "  bun run videos frames <video> <out-dir> [--fps N] [--start S] [--duration S] [--width W]",
].join("\n");

if (import.meta.main) {
  const cmd = parseArgs(process.argv.slice(2));
  if (!cmd) {
    console.error(USAGE);
    process.exit(2);
  }
  if (cmd.kind === "record") {
    const loaded = (await import(resolve(cmd.scenario))) as { default: VideoScenario };
    const files = await record(loaded.default, cmd.out, {
      frames: cmd.frames,
      ...(cmd.fps !== undefined && { fps: cmd.fps }),
    });
    for (const file of files) console.log(file);
  } else {
    const { probe, files } = extractFrames(cmd.input, cmd.out, cmd.options);
    const dims = probe.width && probe.height ? `${probe.width}x${probe.height}` : "unknown";
    const dur = probe.duration !== null ? `${probe.duration.toFixed(2)}s` : "unknown";
    console.error(`video: ${probe.codec ?? "unknown"} ${dims}, ${dur}, fps ${probe.fps ?? "?"}`);
    for (const file of files) console.log(file);
  }
}
