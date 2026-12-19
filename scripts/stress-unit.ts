// Runs `bun run test:unit` over and over and keeps the output of each failing run, to catch a
// flaky test with the evidence the run printed (test/support.ts names a server that answers
// from another's address). Usage: bun scripts/stress-unit.ts [runs=50]
const runs = Number(Bun.argv[2] ?? 50);
let failed = 0;
for (let i = 1; i <= runs; i++) {
  const proc = Bun.spawn(["bun", "run", "test:unit"], { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  const code = await proc.exited;
  console.log(`run ${i}/${runs}: ${code === 0 ? "pass" : "FAIL"}`);
  if (code !== 0) {
    failed++;
    const file = `dist/stress-unit-${i}.log`;
    await Bun.write(file, `${out}\n${err}`);
    console.log(`  kept in ${file}`);
  }
}
console.log(`${failed} of ${runs} runs failed`);
process.exit(failed ? 1 : 0);
