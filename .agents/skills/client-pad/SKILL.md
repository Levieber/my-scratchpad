---
name: client-pad
description: Build or change what `pad`, the command line program, takes, prints and answers, from a new command to one flag, message, help text or exit status. Use when adding a command or an option, listing or deleting something from the terminal, making output that a script or a pipe reads, asking before something is deleted, or making `pad` work on Windows and macOS. Also use when `pad` prints the wrong thing, hangs, or a test in test/cli fails.
---

# The command line

`pad` has two readers at once: a person in a terminal, and a program that reads what it prints. The program may be a script that runs at night, or a coding agent. It can't see that a message looks odd, so what `pad` prints, where, and how it exits are as much a promise as the API's answers.

The rules come from the [Command Line Interface Guidelines](https://clig.dev) and from what went wrong here.

## 1. Look before you write

1. **Use the commands near yours** on a server of its own. Leave `bun run rehearse` running in one terminal. In another, run `bun run --silent rehearse pad ls`, with any command in place of `ls`. It has made-up notes, and `--as member` after `pad` is a second account.
2. **Look at the two outputs apart,** and at the exit status:

   ```sh
   bun run --silent rehearse pad ls '#nothing-has-this' 2>/dev/null; echo "exit $?"
   bun run --silent rehearse pad ls '#nothing-has-this' >/dev/null; echo "exit $?"
   ```

3. **Hold what is there against the rules below.** That a command does something doesn't make it right, so check one before you copy it. Report what breaks a rule, even in code you don't touch, and don't fix it in the same change unless asked.
4. **Write down what it prints for each case,** on stdout, on stderr and with `--json`, before its first line: one, many, none, more than it shows, refused, some of many failed, no server, no sign-in, stopped with Ctrl+C.

## 2. Choose the command

- **A capability is in `pad` when it has a command of its own,** or its reason not to in `contracts/clients.toml`. That an agent can do it through MCP is no reason, and neither is that `pad api` reaches its endpoint.
- **Name it like the ones beside it:** `bun run pad --help` lists them. A thing that isn't a note has a noun, which lists, and verbs after it (`pad trash`, `pad trash restore`). The same act has the same verb everywhere, and no two names mean nearly the same.
- **What it acts on is an argument, and how is a flag.** Take several of the same kind (`<id>...`) when a person would want to. Two arguments of different kinds are easy to swap, so make one a flag.
- **Use the flag that is there** (`src/cli/flags.ts`), or the name other programs give it: `--limit`, `--output`, `--dry-run`. Give a short letter only to one used all the time.
- **Say of every flag which others it can't go with,** even when there are none, in `src/cli/apart.ts`: the help and the refusal come from there. A flag that would be ignored beside another is refused with it, not dropped in silence.
- **Long text comes from stdin or a file too,** with `-` for stdin.
- **What is there already stays.** A name, a flag, a line of output or an exit status that changes breaks someone's script. Add beside it. Where it has to change, the pull request's title has a `!`, and its release note says what to do.

## 3. Build it

1. **The rule goes on the server or in `domain/`,** not in the command, or the other clients answer differently. Needs a new route or field: load `architecture` now.
2. **Encode each value a person typed** before it goes in an address of the API:

   ```ts
   // Wrong: "../notes/abc" deletes a note, and `pad` says that a label is gone
   const deleteLabel = (id: string) => req("DELETE", `/api/labels/${id}`);

   // Right: whatever was typed stays one name, and there is no such label
   const deleteLabel = (id: string) => req("DELETE", `/api/labels/${encodeURIComponent(id)}`);
   ```

3. **Print and refuse through what the commands share** (`src/cli/root.ts`), not in a way of your own. What another command would need too, such as a question or a safe way to write, goes there and not in yours.
4. **Write its help:** one line that says what it does and what may surprise, such as "for good". Each flag says what it takes, with the values when they are few. An example is worth more than a sentence.
5. **Change what tells people about it:** `contracts/clients.toml`, and the page of the app's documentation (`src/modules/docs/server/manual/`), in both languages. Load `writing-docs`.
6. **Decide what a coding agent may run without asking:** what only reads is in `integrations/agents/setup/allowed.ts`, and what always asks is in the adapters, `integrations/agents/adapters/`. One that deletes for good is among those that ask.

## 4. Rules, costliest first

**A failure never exits 0.** A script goes on to its next step, which may delete what it believes was saved. Exit 1 when anything that was asked didn't happen, a server that doesn't answer and output that couldn't be written included.

**When some of many fail, try the rest, and say which is which.** Print what worked on stdout and what didn't on stderr, and exit 1.

```ts
// Wrong: stops at the first failure, and never says what is already gone
Effect.gen(function* () {
  for (const id of ids) yield* client.deleteLabel(id);
  yield* out({ deleted: ids }, () => `deleted ${ids.length} labels`);
});

// Right: each one is tried, and has its own line
Effect.gen(function* () {
  for (const id of ids)
    yield* Effect.matchEffect(client.deleteLabel(id), {
      onSuccess: () => Console.log(`deleted ${id}`),
      onFailure: (error) => {
        process.exitCode = 1;
        return Console.error(`pad: ${id}: ${error.message}`);
      },
    });
});
```

- **When what refused one would refuse each of the others, stop** and say how many are left: no server, a proxy's error in its place, a refused sign-in, a missing scope.
- **When it deletes for good, look for all of them first,** and delete nothing if one isn't there: a name that is wrong may mean that the others are too.
- **When nobody reads the output any more, go on with the change.** With `| head -1` or a full disk, a command that stops there leaves half of it done. A full disk still exits 1 at the end.
- **With `--json`, stdout is one document,** printed at the end, with what worked. Each failure is a line of JSON on stderr, with its id. A command that starts to take several keeps the shape it had for one.

**Stdout has only what the next command reads.** Everything said about it goes to stderr: advice, a warning, a count, progress, a question. A command that makes one thing prints what the next command needs of it, such as its id.

```ts
// Wrong: the next command gets the advice as a part of the id
Effect.gen(function* () {
  yield* out(label, () => `${label.id}\nIt is on no note yet.`);
});

// Right: the id alone goes through the pipe, and the person still reads the advice
Effect.gen(function* () {
  yield* out(label, () => label.id);
  if (!asJson) yield* Console.error("It is on no note yet.");
});
```

**A list that finds nothing prints nothing on stdout,** not even an empty line, and says so on stderr. With `--json` it prints the empty list. Finding nothing is an answer, so it exits 0.

```ts
// Wrong: `wc -l` counts one label, and a loop deletes "(no labels)"
Effect.gen(function* () {
  yield* out(labels, () => labels.map(line).join("\n") || "(no labels)");
});

// Right: nothing to read, and a word for the person
Effect.gen(function* () {
  if (labels.length || asJson) yield* out(labels, () => labels.map(line).join("\n"));
  else yield* Console.error("(no labels)");
});
```

**A list that was cut says so on stderr:** how many it printed, how many there are, and the flag that shows more. Someone who counts 50 lines believes that there are 50. Then run the advice as it is printed, with more things than one answer of the API holds.

**A refusal says what to do next,** in the words of the person's command and not of the API's fields. Name the value that is wrong and those that are right.

```ts
// Wrong: which one, and what else is there?
usage("colors must be a non-empty array of valid colors");

// Right: names it, and says what to type
usage(`--color ${given} isn't a color: ${COLORS.join(", ")}.`);
```

- **No sign-in** names `pad login`, and for an agent `pad agent add`. **No server** names the address that was tried.
- **What the system refuses is a refusal too:** a path that isn't there, a full disk, a file that isn't the person's. Catch it where it happens, and say it in one line. A stack trace is a bug in `pad`.
- **A mistyped command** prints its help on stderr, never on stdout.

These need no example:

- **Never take a secret as an argument:** `ps` shows it to other accounts of the computer, and the shell keeps it in its history. Take it from stdin. A new secret is printed once, on stdout alone, and no message or `--json` of another command repeats it. Load `security` for anything that reads, writes or sends one.
- **`--json` is the API's answer,** or one made for the command, and it only gains fields. An error is JSON too, on stderr.
- **Text goes through a pipe byte for byte, and safely to a terminal.** A note can hold control characters that move the cursor, rewrite a line or change the window's title ([CWE-150](https://cwe.mitre.org/data/definitions/150.html)), and someone else may have written it. Show them as visible marks when stdout is a terminal.
- **Color and movement are for a terminal only,** asked of stdout and stderr apart, and never with `NO_COLOR`. No fact is in the color alone.
- **Expect an older server.** `pad` is updated apart from it. Leave out what a missing field would say, never print `undefined`, and say that the server is older when it lacks the endpoint.
- **Every wait ends.** Say on stderr what a slow command is waiting for, when a person is there to read it. A change that got no answer may have been made, so say that too.
- **Running it again does no harm.** A command cut half way goes on, or starts over without a second copy. A file is written beside its place and moved there when whole.
- **Large output is written as it is read.** A command that only reads ends in silence when the pipe is closed (`| head -1`).
- **Load what one command needs inside that command,** or every other starts slower. Adds a library: load `performance`.

## 5. Ask before what can't be undone

**A thing named in the command is already the answer:** don't ask about an id that was typed. Say "for good" in the command's help and in its answer. Don't ask about what goes to the trash either, and say how to bring it back.

**Ask when more goes than was named:** everything, all that a search finds, or something else that goes along with it.

1. **Read what would go, first.** Nothing there: say so, and exit 0.
2. **Ask on stderr, with the number and "for good".** Only `y` or `yes` goes on. Enter, Ctrl+C and anything else delete nothing, say so and exit 1.
3. **Without a terminal on stdin, never ask:** refuse, delete nothing, and name the flag that goes on without a question, `--yes`. With the flag, never ask at all. It isn't called `--force`, which would mean going past a refusal, such as a note that changed meanwhile.
4. **Delete what was shown, by id,** and not what is there by the time of the answer: someone may have put something there meanwhile. The number in the answer is of what was deleted.

```ts
// Wrong: a script waits for ever, and what arrived meanwhile goes too
Effect.gen(function* () {
  if (yield* ask("Delete all labels?")) yield* client.deleteAllLabels();
});

// Right: a script is told what to add, and only what was counted goes
Effect.gen(function* () {
  const labels = yield* client.labels();
  if (!yes && !process.stdin.isTTY)
    return yield* usage(`This deletes ${labels.length} labels for good: add --yes.`);
  if (!yes && !(yield* ask(`Delete ${labels.length} labels for good?`)))
    return yield* usage("Nothing was deleted.");
  return yield* deleteEach(labels.map((label) => label.id));
});
```

The question protects from a slip, not from a program: `--yes` is easy to add. What an agent may delete is decided by the scopes of its sign-in. A new way to delete for good: load `risky-change` before any code.

## 6. Make it work on Windows and macOS too

`pad` is for Linux, macOS and Windows, and a test that passes on one says nothing about the others.

- **Paths** are joined with `node:path`, and a name that came from a note or a server is cut to its last part before it becomes a file.
- **Start another program with a list of arguments,** never a line for a shell. What opens an address or a file is different on each system: `src/shared/domain/platform.ts`.
- **Give a file as well as a pipe** for bytes and long text (`--file`, a path to write to). PowerShell before 7.4 turns what goes through a pipe or a `>` into text, which [damages bytes](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_pipelines).
- **Take `\r\n` as a line's end** in what is read.
- **A file's mode means nothing on Windows.** What is private is in the person's own folder, besides being `0600`.
- **A program that is running can't be replaced on Windows,** only moved aside.
- **Two names that differ only by upper and lower case** are one file on macOS and Windows.
- **Quote with double quotes in an example** when it has to work everywhere: `cmd` doesn't know the single ones.

Say in your report on which systems you tried it.

## 7. See it work

1. **Test it as a program,** in `test/cli/`: start it, then hold stdout, stderr and the exit status, each apart. Test every case you wrote down in step 1, against a real server (`testServer`).
   - Start it without blocking (`Bun.spawn`): the server is in the same process, and has to answer.
   - A question needs a terminal: the `terminal` option of `Bun.spawn` gives one. Test yes, no, and no terminal.
   - What only breaks once compiled, such as a file it carries, is tested in `test/cli/binary.test.ts`.
2. **Break each guard and see a test fail.** Take out the line that makes it exit 1, then the one that refuses without a terminal, and put each back. Don't skip this: a test that passes without the guard holds nothing. Say in your report which you took out.
3. **Pipe it into the command that would come next,** unchanged. That is the test of what is on stdout.
4. **Break it by hand,** on `bun run rehearse`, with your command in place of `export`:

   ```sh
   bun run --silent rehearse pad export | head -c 20          # it stops, and says nothing
   bun run --silent rehearse pad export > /dev/full; echo $?  # a full disk, on Linux: one line, and 1
   ```

   In a script of yours, start it with `timeout 60` and `</dev/null`: a command that asks a question otherwise waits for an answer that nobody gives. For a command that changes things, look at what it left behind each time. Then end the server and run it again. Read its `--help` as someone who has never seen it.

5. **Run the tests of the area:**

   ```sh
   bun test test/cli test/clients.test.ts test/scripts/pad.test.ts
   ```

6. **Answer `bun run checklist`,** and show in the pull request what the terminal showed: the command, stdout, stderr and the exit status, with made-up data.

In your report, say which cases you ran, which you didn't, and what you found that already broke a rule.
