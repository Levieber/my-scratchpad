import { afterAll, beforeAll, expect, jest, spyOn } from "bun:test";

import { notifyManager, QueryObserver } from "@tanstack/react-query";
import { law } from "@test/laws";
import { serverNote } from "@test/modules/offline/ui/fake-server";
import * as fc from "fast-check";

import { baseOf, fieldsOf } from "@/modules/offline/ui/helpers/outbox";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import type { Note } from "@/shared/domain/domain";
import { ApiError } from "@/shared/ui/helpers/api-error";

// The cache is keyed by the browser's origin.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { keys, queryClient, settle } = await import("@/app/ui/helpers/queries");
const { refetchNotes } = await import("@/app/ui/helpers/refetch-notes");

let printed: ReturnType<typeof spyOn<Console, "error">>;
beforeAll(() => {
  printed = spyOn(console, "error").mockImplementation(() => {});
  jest.useFakeTimers();
});
afterAll(() => {
  jest.useRealTimers();
  printed.mockRestore();
  queryClient.clear();
});

const IDS = ["a", "b"] as const;
type Id = (typeof IDS)[number];
type Step =
  /** A write of this device lands; `also` changes the other note, as a rename does its links. */
  | { do: "save"; id: Id; also: boolean }
  | { do: "delete"; id: Id }
  /** Someone else's write, which this device isn't told of. */
  | { do: "elsewhere"; id: Id }
  /** A read under way reaches the server only now, is answered, or fails. */
  | { do: "arrive" | "answer" | "fail"; read: number }
  /** The screen with the list is left, or opened again. */
  | { do: "leave" }
  | { do: "open" }
  | { do: "runEnds" };

const read = fc.nat({ max: 3 });
const anId = fc.constantFrom(...IDS);
const step: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ do: fc.constant("save" as const), id: anId, also: fc.boolean() }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("delete" as const), id: anId }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("elsewhere" as const), id: anId }) },
  {
    weight: 5,
    arbitrary: fc.record({ do: fc.constantFrom("arrive", "answer", "answer", "fail"), read }),
  },
  { weight: 2, arbitrary: fc.constantFrom({ do: "leave" as const }, { do: "open" as const }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("runEnds" as const) }) },
);

/** The id of the one in each list that says, as its title, which read brought it. */
const MARK = "mark";
const at = (version: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, version)).toISOString();

/** Every read waits until a step answers it, with what the server had when it arrived. */
function world() {
  let clock = 1;
  const stored = new Map<string, Note>();
  const write = (which: Id) =>
    stored.set(which, serverNote({ id: which, title: `v${++clock}`, updated_at: at(clock) }));
  IDS.forEach(write);

  type Read = { of: "list" | Id; had: Map<string, Note>; end: (failed: boolean) => void };
  const reads: Read[] = [];
  const waiting: Read[] = [];
  const ask = (of: Read["of"]) => () =>
    new Promise<Note[] | Note>((resolve, reject) => {
      const number = reads.length;
      const asked: Read = {
        of,
        had: new Map(stored),
        end: (failed) => {
          waiting.splice(waiting.indexOf(asked), 1);
          if (failed) return reject(new ApiError(500, "internal", "boom"));
          if (of === "list")
            return resolve([serverNote({ id: MARK, title: `${number}` }), ...asked.had.values()]);
          const note = asked.had.get(of);
          return note ? resolve(note) : reject(new ApiError(404, "noteNotFound", "gone"));
        },
      };
      reads.push(asked);
      waiting.push(asked);
    });

  /** The version of each note this device last wrote: what it may not show older than. */
  const written = new Map<string, string>();
  const deleted = new Set<string>();
  const checkNote = (note: Note) => {
    const own = written.get(note.id);
    if (own) expect(note.updated_at >= own, `${note.id} is older than saved`).toBe(true);
  };
  const checkList = (list: Note[]) => {
    const notes = list.filter((n) => n.id !== MARK);
    notes.forEach(checkNote);
    expect(notes.filter((n) => deleted.has(n.id))).toEqual([]);
    const { had } = reads[Number(list.find((n) => n.id === MARK)!.title)]!;
    for (const note of had.values()) {
      if (deleted.has(note.id)) continue;
      const drawn = notes.find((n) => n.id === note.id);
      expect(drawn && drawn.updated_at >= note.updated_at, `${note.id} as answered`).toBe(true);
    }
  };

  const shown = new Map<Read["of"], Note[]>();
  /** What a draw found wrong: thrown there, it would be a timer's and not the law's. */
  const broken: unknown[] = [];
  /** Opens what shows the list or one note; what it answers closes it. */
  const open = (of: Read["of"]) => {
    const observer = new QueryObserver<Note[] | Note>(queryClient, {
      queryKey: of === "list" ? keys.list("", 50) : keys.note(of),
      queryFn: ask(of),
      retryDelay: 0,
    });
    const draw = () => {
      const { data } = observer.getCurrentResult();
      if (!data) return;
      const notes = [data].flat();
      shown.set(of, notes);
      try {
        if (of === "list") checkList(notes);
        else notes.forEach(checkNote);
      } catch (e) {
        broken.push(e);
      }
    };
    // As `useQuery` does: told of a change a moment later, it draws what is there by then.
    return observer.subscribe(notifyManager.batchCalls(draw));
  };
  return { stored, write, waiting, written, deleted, shown, broken, open };
}

/** Lets every timer and answer due by now run. */
const settled = async () => {
  for (let timers = 0; timers < 4; timers++) {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    jest.advanceTimersByTime(1);
  }
};

const landed = (id: Id, note: Note | null): Outcome => ({
  sent: note
    ? { op: "save", id, seq: 1, fields: fieldsOf(note), base: baseOf(note) }
    : { op: "delete", id, seq: 1 },
  note,
  merged: false,
  conflict: false,
});

law("what the screen shows while writes and slow reads cross", {
  statement:
    "nothing is drawn older than what this device wrote or the answer it came from, and once a " +
    "run has ended and every read is answered, all that its writes changed is drawn",
  authority: "the contract of `settle` in src/app/ui/helpers/queries.ts",
  limits:
    "no note is made or restored, a write lands the moment the server takes it, and the page of a " +
    "deleted note, which closes, isn't looked at",
  inputs: fc.array(step, { maxLength: 24 }),
  seeds: [1, 2, 3],
  runs: 150,
  check: async (steps) => {
    queryClient.clear();
    const w = world();
    /** What the server had when this device last wrote: someone else's writes wait for a poll. */
    let due = new Map<string, Note>();
    const land = (each: Id) => {
      due = new Map(w.stored);
      settle(landed(each, w.stored.get(each) ?? null));
    };
    const take = (s: Step) => {
      if (s.do === "runEnds") return void refetchNotes();
      if (s.do === "open") return void (closeList ??= w.open("list"));
      if (s.do === "leave") {
        closeList?.();
        closeList = undefined;
        return;
      }
      if ("read" in s) {
        const asked = w.waiting[s.read];
        if (s.do === "arrive" && asked) asked.had = new Map(w.stored);
        else asked?.end(s.do === "fail");
        return;
      }
      if (!w.stored.has(s.id)) return;
      if (s.do === "delete") {
        w.stored.delete(s.id);
        w.deleted.add(s.id);
        return land(s.id);
      }
      if (s.do === "save" && s.also) IDS.filter((id) => w.stored.has(id)).forEach(w.write);
      w.write(s.id);
      if (s.do === "elsewhere") return;
      w.written.set(s.id, w.stored.get(s.id)!.updated_at);
      land(s.id);
    };
    let closeList: (() => void) | undefined = w.open("list");
    const closes = IDS.map(w.open);
    try {
      for (const s of steps) {
        take(s);
        await settled();
      }
      take({ do: "open" });
      take({ do: "runEnds" });
      await settled();
      while (w.waiting.length) {
        w.waiting[0]!.end(false);
        await settled();
      }
      if (w.broken.length) throw w.broken[0];
      for (const [id, { updated_at }] of due)
        for (const of of ["list", id as Id] as const) {
          const drawn = w.shown.get(of)?.find((n) => n.id === id);
          expect(drawn && drawn.updated_at >= updated_at, `${id} in ${of}`).toBe(true);
        }
    } finally {
      closeList?.();
      closes.forEach((close) => close());
      queryClient.clear();
    }
  },
});
