// Runs before every test file (bunfig.toml). Hashing a password is slow on purpose, which protects
// people and tells a test nothing: here each takes a millisecond. What the server really asks for
// is held by test/modules/access/server/auth.test.ts, in a process without this.
const hash = Bun.password.hash.bind(Bun.password);

Bun.password.hash = (password, algorithm) =>
  hash(
    password,
    typeof algorithm === "object" && algorithm.algorithm === "argon2id"
      ? { ...algorithm, memoryCost: 8, timeCost: 1 }
      : algorithm,
  );
