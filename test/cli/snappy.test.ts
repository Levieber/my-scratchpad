import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";

import { snappyDecode } from "@/cli/snappy";

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("snappy", () => {
  test("reads literals and every kind of copy", () => {
    // 6 bytes: the literal "abc", then a 1-byte-offset copy of 3 (4 + 0 would be 4: so use a 2-byte
    // offset copy of length 3), which spells "abcabc".
    expect(text(snappyDecode(Uint8Array.of(6, 0x08, 97, 98, 99, 0x0a, 3, 0)))).toBe("abcabc");
    // A copy that overlaps what it writes is a run: "a" then 7 more, offset 1 (copy1: length 7 → tag 3<<2|1).
    expect(text(snappyDecode(Uint8Array.of(8, 0x00, 97, (3 << 2) | 1, 1)))).toBe("aaaaaaaa");
    // A 4-byte-offset copy.
    expect(
      text(snappyDecode(Uint8Array.of(8, 0x0c, 97, 98, 99, 100, (3 << 2) | 3, 4, 0, 0, 0))),
    ).toBe("abcdabcd");
    expect(snappyDecode(Uint8Array.of(0))).toEqual(new Uint8Array());
  });

  test("reads what GitHub stores: a real attestation bundle", () => {
    const bundle = JSON.parse(
      text(snappyDecode(readFileSync(join(ROOT, "test/fixtures/attestation-bundle.json.sn")))),
    );
    expect(bundle.mediaType).toContain("sigstore.bundle");
    expect(bundle.dsseEnvelope.payload).toBeString();
  });

  test("refuses what is cut short or points outside itself", () => {
    const bad =
      (...bytes: number[]) =>
      () =>
        snappyDecode(Uint8Array.from(bytes));
    expect(bad()).toThrow("bad length");
    expect(bad(0x80, 0x80, 0x80, 0x80, 0x80, 0x01)).toThrow("bad length");
    expect(bad(3, 0x08, 97)).toThrow("truncated");
    expect(bad(3)).toThrow("truncated");
    expect(bad(2, 0x08, 97, 98, 99)).toThrow("literal too long");
    expect(bad(4, 0x00, 97, (0 << 2) | 1, 0)).toThrow("bad copy");
    expect(bad(5, 0x00, 97, (0 << 2) | 1, 9)).toThrow("bad copy");
    expect(bad(5, 0x00, 97, (3 << 2) | 2)).toThrow("truncated");
    // A literal whose length takes extra bytes (a long one), and is cut short.
    expect(bad(70, 60 << 2, 69)).toThrow("truncated");
    expect(bad(70, 60 << 2)).toThrow("truncated");
  });

  test("reads a literal long enough to say its length in a byte", () => {
    const body = Uint8Array.from({ length: 70 }, (_, k) => 65 + (k % 26));
    const encoded = Uint8Array.from([70, 60 << 2, 69, ...body]);
    expect(snappyDecode(encoded)).toEqual(body);
  });
});
