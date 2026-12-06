// Property tests stated as laws, under `bun test` with fast-check: each law runs generated
// histories through the production code and through a model written apart from it, and compares
// what each observed. docs/implementing.md says when to write one.
import { describe, expect, test } from "bun:test";

import * as fc from "fast-check";

/** What a law claims, on whose word, and what it leaves out. */
export type Statement = {
  statement: string;
  /** Where the claim comes from: an issue, a doc, the module's own contract. */
  authority: string;
  /** What the law doesn't cover, so a passing run isn't read as more than it is. */
  limits: string;
};

/** A history built by hand to reach a rare state that random generation could skip. */
export type Constructed<H, S extends string> = { name: string; enters: readonly S[]; history: H };

export type Law<H, O, S extends string> = Statement & {
  histories: fc.Arbitrary<H>;
  /** The production code, run on one history; `reach` records each declared state it passes. */
  run: (history: H, reach: (state: S) => void) => O | Promise<O>;
  /** What the production code should observe, worked out without it. */
  model: (history: H) => O;
  /** Every state a campaign must reach: each is entered by at least one constructed history. */
  states: readonly S[];
  constructed: readonly Constructed<NoInfer<H>, NoInfer<S>>[];
  /** Fixed seeds, run on every `bun test` so a regression shows up the same way each time. */
  seeds?: readonly number[];
  /** Histories per seed. */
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

/** Registers a law: its constructed histories, its fixed-seed campaigns and one random campaign. */
export function law<H, O, S extends string>(name: string, spec: Law<H, O, S>) {
  const check = async (history: H, reached: Set<S>) => {
    const observed: unknown = await spec.run(history, (s) => void reached.add(s));
    expect(observed).toEqual(spec.model(history));
  };

  const campaign = async (seed: number, path?: string) => {
    const details = await fc.check(
      fc.asyncProperty(spec.histories, (h) => check(h, new Set())),
      { seed, numRuns: spec.runs ?? 100, ...(path && { path }) },
    );
    if (!details.failed) return;
    const hint = `PROPERTY_SEED=${details.seed} PROPERTY_PATH=${details.counterexamplePath} bun test -t "${testPattern(name)}"`;
    const cause = details.errorInstance;
    throw new Error(
      `Law broken: ${spec.statement}\nAuthority: ${spec.authority}\nReplay: ${hint}\n\n` +
        `${await fc.asyncDefaultReportMessage(details)}\n\n` +
        (cause instanceof Error ? cause.message : String(cause)),
      { cause },
    );
  };

  describe(name, () => {
    test("every declared state has a constructed history entering it", () => {
      const entered = new Set(spec.constructed.flatMap((c) => c.enters));
      expect(spec.states.filter((s) => !entered.has(s))).toEqual([]);
    });

    for (const c of spec.constructed) {
      test(`constructed: ${c.name}`, async () => {
        const reached = new Set<S>();
        await check(c.history, reached);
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
