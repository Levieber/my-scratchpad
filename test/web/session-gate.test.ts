import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { Unauthorized } from "@/web/lib/api-error";
import { SessionGate } from "@/web/lib/session-gate";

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
  test("asks once, and sends nothing when this browser isn't signed in", async () => {
    let asks = 0;
    const gate = new SessionGate(() => Promise.resolve((asks++, false)));
    const request = counted([200, 200]);
    await refused(gate.send(request.send));
    await refused(gate.send(request.send));
    expect([asks, request.sent()]).toEqual([1, 0]);
  });

  test("shuts after a 401, until signed in", async () => {
    const gate = new SessionGate(() => Promise.resolve(true));
    expect(await gate.send(answer(401))).toEqual({ status: 401 });
    await refused(gate.send(answer(200)));
    gate.signedIn();
    expect(await gate.send(answer(200))).toEqual({ status: 200 });
  });

  test("sends again a request refused before a sign-in that came while it was out", async () => {
    const gate = new SessionGate(() => Promise.resolve(true));
    const request = counted([401, 200]);
    const res = await gate.send(async () => {
      const first = await request.send();
      if (first.status === 401) gate.signedIn();
      return first;
    });
    expect([res.status, request.sent()]).toEqual([200, 2]);
  });

  test("lets requests through while the server can't be asked, and asks again", async () => {
    let online = false;
    const gate = new SessionGate(() =>
      online ? Promise.resolve(false) : Promise.reject(new Error("offline")),
    );
    expect(await gate.send(answer(200))).toEqual({ status: 200 });
    online = true;
    await refused(gate.send(answer(200)));
  });

  test("started on what is already known, asks nothing", async () => {
    let asks = 0;
    const gate = new SessionGate(() => Promise.resolve((asks++, true)));
    const request = counted([200]);
    gate.start(false);
    await refused(gate.send(request.send));
    gate.start(true);
    await gate.send(request.send);
    expect([asks, request.sent()]).toEqual([0, 1]);
  });
});

type Op = "sign in" | "sign out" | "200" | "401";

law("the gate between sign-ins", {
  statement:
    "nothing is sent from a refusal or a sign-out until the next sign-in, and what is told last is whether it is open",
  authority: "the contract of SessionGate (web/lib/session-gate.ts)",
  limits: "one request at a time; a sign-in while a request is out is the example above",
  inputs: fc.tuple(
    fc.boolean(),
    fc.array(fc.constantFrom<Op>("sign in", "sign out", "200", "401"), { maxLength: 20 }),
  ),
  run: async ([start, ops]) => {
    const told: boolean[] = [];
    const gate = new SessionGate(
      () => Promise.resolve(true),
      (open) => told.push(open),
    );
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
