import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { SessionGate } from "@/modules/access/ui/helpers/session-gate";
import { Unauthorized } from "@/shared/ui/helpers/api-error";

const answer = (status: number) => () => Promise.resolve({ status });
const refused = async (sent: Promise<unknown>) =>
  expect(await sent.catch((e: unknown) => e)).toBeInstanceOf(Unauthorized);

function counted(statuses: number[]) {
  let sent = 0;
  return {
    send: () => Promise.resolve({ status: statuses[sent++]! }),
    sent: () => sent,
  };
}

describe("the session gate", () => {
  test("sends nothing until it is open", async () => {
    const gate = new SessionGate();
    const request = counted([200]);
    await refused(gate.send(request.send));
    gate.start(true);
    await gate.send(request.send);
    expect(request.sent()).toBe(1);
  });

  test("shuts after a 401, until signed in", async () => {
    const gate = new SessionGate();
    gate.start(true);
    expect(await gate.send(answer(401))).toEqual({ status: 401 });
    await refused(gate.send(answer(200)));
    gate.signedIn();
    expect(await gate.send(answer(200))).toEqual({ status: 200 });
  });

  // The marker is the browser's, so a sign-in in another tab changes it too.
  test("sends again a request refused after the marker changed while it was out", async () => {
    let marker = "old";
    const told: boolean[] = [];
    const gate = new SessionGate(
      (open) => told.push(open),
      () => marker,
    );
    gate.start(true);
    const request = counted([401, 200]);
    const res = await gate.send(async () => {
      const first = await request.send();
      if (first.status === 401) marker = "new";
      return first;
    });
    expect([res.status, request.sent(), told]).toEqual([200, 2, []]);
  });

  test("says it shut once, however many refusals arrive", async () => {
    const told: boolean[] = [];
    const gate = new SessionGate((open) => told.push(open));
    gate.start(true);
    await Promise.all([gate.send(answer(401)), gate.send(answer(401))]);
    expect(told).toEqual([false]);
  });
});

type Op = "sign in" | "sign out" | "200" | "401";

law("the gate between sign-ins", {
  statement:
    "nothing is sent from a refusal or a sign-out until the next sign-in, and what is told last is whether it is open",
  authority: "the contract of SessionGate (access/ui/helpers/session-gate.ts)",
  limits: "one request at a time; a sign-in while a request is out is the example above",
  inputs: fc.tuple(
    fc.boolean(),
    fc.array(fc.constantFrom<Op>("sign in", "sign out", "200", "401"), { maxLength: 20 }),
  ),
  run: async ([start, ops]) => {
    const told: boolean[] = [];
    const gate = new SessionGate((open) => told.push(open));
    gate.start(start);
    const sent: number[] = [];
    for (const [i, op] of ops.entries())
      if (op === "sign in") gate.signedIn();
      else if (op === "sign out") gate.signedOut();
      else
        await gate
          .send(() => {
            sent.push(i);
            return Promise.resolve({ status: Number(op) });
          })
          .catch((e: unknown) => expect(e).toBeInstanceOf(Unauthorized));
    return { sent, open: told.at(-1) ?? start };
  },
  model: ([start, ops]) => {
    let open = start;
    const sent: number[] = [];
    for (const [i, op] of ops.entries())
      if (op === "sign in") open = true;
      else if (op === "sign out") open = false;
      else if (open) {
        sent.push(i);
        open = op === "200";
      }
    return { sent, open };
  },
});
