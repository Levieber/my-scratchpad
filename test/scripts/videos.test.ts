import { describe, expect, test } from "bun:test";

import { buildFrameArgs, buildTranscodeArgs, parseArgs } from "@scripts/videos";

describe("scripts/videos", () => {
  test("parses record arguments with optional frame extraction", () => {
    expect(parseArgs(["record", "scenario.ts", "dist/out"])).toEqual({
      kind: "record",
      scenario: "scenario.ts",
      out: "dist/out",
      frames: false,
      fps: undefined,
    });
    expect(parseArgs(["record", "scenario.ts", "dist/out", "--frames", "--fps", "2"])).toEqual({
      kind: "record",
      scenario: "scenario.ts",
      out: "dist/out",
      frames: true,
      fps: 2,
    });
    expect(parseArgs(["record", "scenario.ts"])).toBeNull();
    expect(parseArgs(["record", "scenario.ts", "dist/out", "--bogus"])).toBeNull();
  });

  test("parses frames arguments with time window and scale", () => {
    expect(
      parseArgs([
        "frames",
        "clip.mov",
        "dist/frames",
        "--fps",
        "0.5",
        "--start",
        "2",
        "--duration",
        "6",
        "--width",
        "1280",
      ]),
    ).toEqual({
      kind: "frames",
      input: "clip.mov",
      out: "dist/frames",
      options: { fps: 0.5, start: "2", duration: "6", width: 1280 },
    });
    expect(parseArgs(["unknown", "a", "b"])).toBeNull();
  });

  test("builds portable H.264 MP4 transcode arguments", () => {
    expect(buildTranscodeArgs("/tmp/in.webm", "/tmp/out.mp4")).toEqual([
      "-y",
      "-v",
      "error",
      "-i",
      "/tmp/in.webm",
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      "/tmp/out.mp4",
    ]);
  });

  test("builds frame extraction arguments with optional seek, duration, and width", () => {
    expect(buildFrameArgs("/tmp/bug.mov", "/tmp/out")).toEqual([
      "-y",
      "-v",
      "error",
      "-i",
      "/tmp/bug.mov",
      "-vf",
      "fps=1",
      "/tmp/out/frame-%03d.png",
    ]);
    expect(
      buildFrameArgs("/tmp/bug.mov", "/tmp/out", {
        fps: 2,
        start: "00:00:03",
        duration: "5",
        width: 1280,
      }),
    ).toEqual([
      "-y",
      "-v",
      "error",
      "-ss",
      "00:00:03",
      "-i",
      "/tmp/bug.mov",
      "-t",
      "5",
      "-vf",
      "fps=2,scale=1280:-2",
      "/tmp/out/frame-%03d.png",
    ]);
    expect(() => buildFrameArgs("/tmp/bug.mov", "/tmp/out", { fps: 0 })).toThrow();
    expect(() => buildFrameArgs("/tmp/bug.mov", "/tmp/out", { width: -10 })).toThrow();
  });
});
