// Snappy's raw block format, decompression only. GitHub keeps newer attestations compressed this
// way and answers with a `bundle_url` instead of the bundle (src/cli/update.ts); Bun has no
// decoder for it, and a dependency for forty lines isn't worth it. Anything malformed throws.

export const snappyDecode = (input: Uint8Array): Uint8Array => {
  let i = 0;
  let length = 0;
  for (let shift = 0; ; shift += 7) {
    const byte = input[i++];
    if (byte === undefined || shift > 28) throw new Error("snappy: bad length");
    length += (byte & 0x7f) * 2 ** shift;
    if (byte < 0x80) break;
  }
  const out = new Uint8Array(length);
  let o = 0;
  const need = (n: number) => {
    if (i + n > input.length) throw new Error("snappy: truncated");
  };
  while (o < length) {
    const tag = input[i++];
    if (tag === undefined) throw new Error("snappy: truncated");
    const kind = tag & 3;
    let copyLength: number;
    let offset: number;
    if (kind === 0) {
      let n = tag >> 2;
      if (n >= 60) {
        const bytes = n - 59;
        need(bytes);
        n = 0;
        for (let b = 0; b < bytes; b++) n += input[i + b]! * 2 ** (8 * b);
        i += bytes;
      }
      n += 1;
      need(n);
      if (o + n > length) throw new Error("snappy: literal too long");
      out.set(input.subarray(i, i + n), o);
      i += n;
      o += n;
      continue;
    }
    if (kind === 1) {
      need(1);
      copyLength = 4 + ((tag >> 2) & 7);
      offset = ((tag >> 5) << 8) | input[i++]!;
    } else {
      const bytes = kind === 2 ? 2 : 4;
      need(bytes);
      copyLength = (tag >> 2) + 1;
      offset = 0;
      for (let b = 0; b < bytes; b++) offset += input[i + b]! * 2 ** (8 * b);
      i += bytes;
    }
    if (offset === 0 || offset > o || o + copyLength > length) throw new Error("snappy: bad copy");
    // Byte by byte: a copy may overlap what it writes, which is how a run is encoded.
    for (let c = 0; c < copyLength; c++, o++) out[o] = out[o - offset]!;
  }
  return out;
};
