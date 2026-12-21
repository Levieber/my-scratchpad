// Property tests stated as laws, under `bun test` with fast-check. How to write one:
// docs/architecture.md, Tooling; when: .agents/skills/ship-change/SKILL.md.
import { describe, expect, test } from "bun:test";
import { relative } from "node:path";

import * as fc from "fast-check";

type Reach<S> = (state: S) => void;

/**
 * Either a check that asserts on the code's output (with `expect`), or the code's observation
 * (`run`) and what a model written apart from it says it should be (`model`), compared whole.
 */
type Check<I, O, S> =
  | { check: (input: I, reach: Reach<S>) => void | Promise<void> }
  | { run: (input: I, reach: Reach<S>) => O | Promise<O>; model: (input: I) => O };

type Law<I, O, S extends string> = Check<I, O, S> & {
  /** What the law claims. */
  statement: string;
  /** On whose word: a doc, or the module's own contract. */
  authority: string;
  /** What it doesn't cover, so a passing run isn't read as more than it is. */
  limits: string;
  /** Generated inputs: values for a pure function, histories of operations for a stateful one. */
  inputs: fc.Arbitrary<I>;
  /** States the law must reach, each entered by one of `constructed` (rare paths, built by hand). */
  states?: readonly S[];
  constructed?: readonly { name: string; enters: readonly NoInfer<S>[]; input: NoInfer<I> }[];
  /** Fixed seeds, run on every `bun test` so a regression shows up the same way each time. */
  seeds?: readonly number[];
  /** Inputs per seed. */
  runs?: number;
};

/** `PROPERTY_SEED` (and `PROPERTY_PATH`, to jump to the shrunk case) replay a random campaign. */
const replay = () => {
  // An empty PROPERTY_SEED would read as seed 0 and quietly pin the random campaign.
  const raw = process.env["PROPERTY_SEED"]?.trim();
  const seed = raw ? Number(raw) : Number.NaN;
  return Number.isInteger(seed)
    ? { seed, path: process.env["PROPERTY_PATH"] }
    : { seed: Math.floor(Math.random() * 2 ** 31), path: undefined };
};

// `bun test -t` reads a regex, and the replay line is pasted into a shell inside double quotes.
const testPattern = (name: string) =>
  name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\\"$`]/g, "\\$&");

/** The test file that called `law()`, so a replay runs that file alone. */
const caller = () => {
  const file = new Error().stack?.match(/\/[^\s():]+\.test\.tsx?/)?.[0];
  return file ? `${relative(process.cwd(), file)} ` : "";
};

/** Registers a law: its constructed inputs, its fixed-seed campaigns and one random campaign. */
export function law<I, O, S extends string>(name: string, spec: Law<I, O, S>) {
  const file = caller();
  const check = async (input: I, reach: Reach<S>) => {
    if ("check" in spec) return spec.check(input, reach);
    const observed: unknown = await spec.run(input, reach);
    return expect(observed).toEqual(spec.model(input));
  };
  const ignore = () => {};

  const campaign = async (seed: number, path?: string) => {
    const showStats = process.env["PROPERTY_STATS"] === "1" && Boolean(spec.states?.length);
    const counts = new Map<string, number>();
    let numValues = 0;
    let details: fc.RunDetails<[I]> | undefined;
    let report = "";
    try {
      await fc.assert(
        fc.property(spec.inputs, async (input) => {
          if (!showStats) return check(input, ignore);
          const reached = new Set<S>();
          try {
            await check(input, (s) => void reached.add(s));
          } finally {
            numValues += 1;
            for (const s of reached) counts.set(s, (counts.get(s) ?? 0) + 1);
          }
        }),
        {
          seed,
          numRuns: spec.runs ?? 100,
          ...(path && { path }),
          noDefaultPlugins: true,
          plugins: [
            () => ({
              onAllRunsComplete: (run) => {
                details = run;
              },
            }),
            fc.defaultReporter(),
          ],
        },
      );
    } catch (error) {
      if (!details?.failed) throw error;
      report = error instanceof Error ? error.message : String(error);
    }
    if (showStats && numValues > 0) {
      const lines: string[] = [];
      fc.logStatistics({ counts, numValues }, (line) => lines.push(line));
      console.log(`\n[${name} | seed ${seed}]\n${lines.join("\n")}`);
    }
    if (!details?.failed) return;
    const hint = `PROPERTY_SEED=${details.seed} PROPERTY_PATH=${details.counterexamplePath} bun test ${file}-t "${testPattern(name)}"`;
    const cause = details.errorInstance;
    throw new Error(
      `Law broken: ${spec.statement}\nAuthority: ${spec.authority}\nReplay: ${hint}\n\n` +
        `${report}\n\n` +
        (cause instanceof Error ? cause.message : String(cause)),
      { cause },
    );
  };

  describe(name, () => {
    const constructed = spec.constructed ?? [];
    if (spec.states?.length)
      test("every declared state has a constructed input entering it", () => {
        const entered = new Set(constructed.flatMap((c) => c.enters));
        expect(spec.states!.filter((s) => !entered.has(s))).toEqual([]);
      });

    for (const c of constructed) {
      test(`constructed: ${c.name}`, async () => {
        const reached = new Set<S>();
        await check(c.input, (s) => void reached.add(s));
        expect(c.enters.filter((s) => !reached.has(s))).toEqual([]);
      });
    }

    for (const seed of spec.seeds ?? [42]) {
      test(`seed ${seed}`, () => campaign(seed));
    }

    test("random seed", () => {
      const { seed, path } = replay();
      return campaign(seed, path);
    });
  });
}
