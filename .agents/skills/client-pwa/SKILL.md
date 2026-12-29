---
name: client-pwa
description: Build or change what a person sees and touches in the web app (the PWA), from a whole screen to one button, dialog, list, form, color or message. Use when adding a feature to a screen, restyling one, choosing or making a control, fixing a layout, or making something work on a phone, offline, by keyboard, with a screen reader, in dark mode or in Portuguese. Also use when a test of the design, contrast, names, patterns or texts fails.
---

# The web app

One person's notes, on a computer and on a phone, often with a poor connection, while agents change the same notes. The app is a client of the API like any other: it shows what the server decides, and keeps what the person typed whatever happens to the connection.

**How it should look is still open?** Load `prototype` and agree on it first. This skill builds what is decided. New code follows the look of today's tokens and components, and doesn't give one screen a look of its own.

**A restyle shows better what is there.** A search, a filter or an action that nobody asked for is an idea for your report, not a part of the change.

## 1. Look before you write

1. **Use the screen** you will change: `bun run dev`, with made-up notes. Try it at 320 px wide too. Hold what it already does against the rules below, and make a request fail: report what breaks one, even in code you don't touch.
2. **Read what will be asked:** `bun run checklist screens --all`.
3. **Look for the same kind of thing elsewhere:** another list with these rows, another dialog that deletes. What works the same looks, reads and is named the same on every screen. Change them together, or say in your report which ones now differ and why.
4. **Write down every state** of what you will build, before its first line: not read yet, empty, one, many, very long, being changed, failed, offline, opened by a button and closed again, and for someone who may not do it. Most mistakes here are a state that nobody drew.
5. **Compare the request with the rules below,** at both ends of a setting too. Where it would break one, keep the rule and do the rest: text made smaller for reading, and still `1rem` where one types. Say so in your report, and never write a test that expects the broken rule.

## 2. Choose the control

**Look in `src/shared/ui/components/` first** (`ls src/shared/ui/components/*`), and see them in use on `/_dev/components`, under `bun run dev`. Import from there only in a screen. When neither its name nor its comment says what one is for, look at a screen that uses it.

Choose by what the person does, not by how it looks:

- **Goes somewhere:** a link, so that it opens in a new tab. **Does something:** a button. One main button on a screen, and the others quieter.
- **Picks one:** all options in sight when they are few, a select when they are many, with a search when the list grows with the person's data.
- **Picks several:** toggles or checkboxes when few, a select of many otherwise.
- **Turns something on at once:** a switch. **Chooses something to send later:** a checkbox.
- **Acts on one row:** in sight when it is what people come for, in the row's menu otherwise.
- **Has to be answered before going on:** a dialog. Not for what a line on the screen can say.

**None fits?** Try a new option of one that nearly does, unless it would then have two jobs. Else make one: "Make or change a control" below.

**Say that something went wrong in the first of these that fits:**

1. A field's value: the error of its `FormField`, under it, with what to write instead. Say the rule before too, as its hint.
2. Something missing from the screen, or wrong until someone acts: a card where the content would be, with the button that fixes it.
3. How an action went, or why a control can't be used now: one line beside it.
4. An action whose place is gone, such as a deleted row: a toast.

## 3. Build it

1. **The rule and the data first.** What is decided goes in `domain/` or on the server, as `architecture` says, and not in a component. Needs a new route or field: load `architecture` now.
2. **Read and write through a hook** in the subject's `ui/hooks/`. The component asks the hook, and never calls the API itself. A change to a note goes through the offline outbox (`src/modules/offline/ui/helpers/outbox.ts`), never straight to the API: sent straight, it is lost without a connection, and can write over what was typed since.
3. **Draw every state you wrote down,** starting from the narrowest screen and adding room.
4. **Write each text in every language** of `src/shared/i18n/`, at the same time. Say what happens to the person's things, in everyday words.
5. **Change the app's documentation** (`src/modules/docs/server/manual/`) when a person would do something differently: load `writing-docs`.

## 4. Rules, costliest first

**Not read yet isn't empty.** Someone who reads "No notes yet" while their notes are on the way thinks that they are lost. The same goes for a count of 0.

```tsx
// Wrong: says that there is nothing before the server has answered
const { data: labels = [] } = useLabels();
return labels.length === 0 ? <NoLabels /> : <LabelList labels={labels} />;

// Right: undefined until the first answer, and only then empty
const { data: labels } = useLabels();
if (!labels) return <Loading shape="rows" />;
return labels.length === 0 ? <NoLabels /> : <LabelList labels={labels} />;
```

- **Keep what is on the screen while something newer is read,** marked as busy. A poll and the next page mark nothing.
- **A failed read says so, with a way to try again,** and one without a connection says that. Neither is "empty".

**When some of many fail, say what is done and what isn't.** Otherwise the person can't tell what is gone, and doing it all again may do harm.

```ts
// Wrong: the first failure hides that the others were deleted
await Promise.all(labels.map((label) => api.deleteLabel(label.id)));
done(t.labels.deleted(labels.length));

// Right: counts both, and the ones left stay in the list
const results = await Promise.allSettled(labels.map((label) => api.deleteLabel(label.id)));
const left = results.filter((result) => result.status === "rejected").length;
if (left === 0) done(t.labels.deleted(labels.length));
else toast.warning(t.labels.someDeleted(labels.length - left, left));
```

**Ask before what can't be undone, and offer Undo for the rest.** The question names what goes, or how many, and its button says the act ("Delete forever"), not "OK". When a search or a filter hides some of what goes, it says that too.

**Keep a button's word on a phone.** The hint of an icon opens on hover or focus, which a finger doesn't have, so whoever doesn't know the icon can't find out. An icon alone is for what everybody knows, such as closing. Short of room, move actions to a menu, where each has its word.

```tsx
// Wrong: on a phone, an arrow that nobody explains
<Button onClick={restore}>
  <RotateCcwIcon />
  <span className="max-wide:hidden">{t.common.restore}</span>
</Button>

// Right: the word stays, and the row wraps to make room for it
<Button onClick={restore}>
  <RotateCcwIcon />
  {t.common.restore}
</Button>
```

- **Nothing is only on hover,** by color alone or by dragging alone: there is also a way to see it by touch, a word or a shape, and a button or a menu that moves it.

**Read from shared state only the value you need.** A component that takes the whole state is drawn again at each key typed anywhere, with all that is under it.

```tsx
// Wrong: every key in the search box draws the whole list again
const { sort } = useSyncExternalStore(search.subscribe, search.get);

// Right: draws again only when the sort changes
const sort = useSyncExternalStore(search.subscribe, () => search.get().sort);
```

**Keep focus where the person was.** When what had focus goes, the browser drops it on the page, and the next Tab starts from the top.

- **A row that is deleted** hands it to the next row, or to the list's heading after the last. **One that moves** takes it along (`focusKey`, on the trigger of a menu).
- **A button that is sending** is `pending`, not `disabled`: it keeps focus and its name, and a second press sends nothing.
- **A dialog or a menu** gives focus back to what opened it.

**Give a read that isn't made yet a key of its own.** Two reads under one key share an answer and a way to ask, and one breaks the other.

```ts
// Wrong: "nothing chosen" and "an empty search" are the same read
useQuery({ queryKey: keys.count(text ?? ""), queryFn: text === null ? skipToken : count });

// Right: null is a key of its own
useQuery({ queryKey: keys.count(text), queryFn: text === null ? skipToken : count });
```

**Write whole sentences in the dictionary,** with a function for what changes. Word order, plurals and gender differ, so pieces put together are right in one language only.

```tsx
// Wrong: a sentence in pieces, an English plural and an English date
<p>
  {t.labels.deleted} {count} {count === 1 ? t.labels.label : t.labels.labels}
</p>;

// Right: each language writes its own sentence
<p>{t.labels.deletedCount(count)}</p>;
```

These need no example:

- **Dates and numbers are in the app's language,** not the browser's or the server's, and a moment is shown in the time zone chosen in Settings. Where the server decides by another clock, such as which day a backup counts for, show both. Text in another language, such as an error in English, is marked with its `lang`.
- **What a person wrote is shown as they wrote it:** a title or a tag is plain text, never read as Markdown or HTML. Changes how a note is shown: load `security` now.
- **Announce what changes without taking focus,** such as "Saved", in a live region that is on the page before its text is (`useSaid`). One that arrives with its text is often not read out.
- **Count time that passes with `performance.now()`,** not with the clock: it can be set back, and the wait then doesn't end.
- **An effect is for what is outside React.** What follows from other values is worked out while drawing.
- **Load a page of its own when it is opened,** the way `src/app/ui/components/frame/shell.tsx` loads the others. React can keep the fallback of a `Suspense` up for a moment after the code has come.
- **Adds a library, something polled, a long list or work at each key:** load `performance` now, and measure before and after.

## 5. Make it fit and be read by everyone

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA is the minimum, not the aim.

- **Contrast:** 4.5:1 for text, and 3:1 for large text, a control's edge, a chosen state and the focus ring, in light and in dark. Between options that pass, choose by eye in both themes, with APCA as a second opinion. Below the minimum is for the user to approve: list it with its reason, and don't decide it yourself.
- **Colors, sizes and corners are names,** from `src/shared/ui/styles/index.css`, which says what each is for. A new one is a decision about the whole app, so ask.
- **Phone first:** nothing scrolls sideways at 320 px, which is also what a computer shows at 400% zoom. A table or a board scrolls inside its own box. A target is at least 24×24 px, and what is typed in is at least `1rem`, or iOS zooms in.
- **Let what grows shrink.** What holds text in a row needs `min-w-0`, or a long title pushes the buttons out of the screen. Cut the title, before the state or the date beside it.
- **Give every list a limit,** a page or "show all". A chip for each value is fine with 5 tags and not with 300.
- **One thing scrolls.** What is sticky doesn't cover what has focus.
- **Nothing jumps:** keep the room of what comes and goes. Nothing moves under `prefers-reduced-motion`.
- **Use the element that already does it** (`button`, `a`, `label`, `ul`, `h2`) before a `role`. A role promises its keys, and [no ARIA is better than bad ARIA](https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/).
- **Every control has a name of its own** where it is: in a list, `Restore "Trip"`, not eight times "Restore". The name has the words in sight. A toggle keeps one name, and its state changes.

## Make or change a control

1. **Find its [ARIA pattern](https://www.w3.org/WAI/ARIA/apg/patterns/),** for its roles and every key it answers to.
2. **Start from the library's,** in `src/shared/ui/primitives/`: `bunx shadcn add <name> --dry-run` shows what it would bring, and without `--dry-run` it writes it. Keep the changes already made to the files there. Only this folder imports the library, so that it can be replaced without touching a screen. Write your own only when it can't do what the pattern asks, and say why in a comment.
3. **Wrap it** in `src/shared/ui/components/`, with the props the others have: `value` and `onValueChange`, `open` and `onOpenChange`, `disabled`, `destructive`. Its `data-slot` starts with `pad-`, and nothing of the library shows in its props or its attributes.
4. **Show every state** of it on `/_dev/components` (`src/app/ui/components/dev/sections/`), in both themes, disabled and with a long text included.
5. **Hold its pattern with a test:** `patternProblems` in `test/e2e/patterns.test.ts`, on a screen that uses it.

## 6. See it work

1. **Test what a person notices,** in a browser (`test/e2e/`): find things by their role and name, as they would. Hold the answer back (`holdNext`), fail it (`failing`), and go offline. A layout gets a test that measures it, and that you saw fail. Before you count things or say that one is gone, wait for what shows that the change is over, such as the last row to arrive or a list that has finished closing: a count taken at once passes here and fails on a slower machine.
2. **Run the area's browser tests, and these:**

   ```sh
   bun test test/shared/ui test/app/ui test/architecture.test.ts
   bun test test/e2e/layout.test.ts test/e2e/contrast.test.ts test/e2e/names.test.ts test/e2e/patterns.test.ts
   ```

   They cover the screens they name. Add a new screen, dialog or state to them.

3. **Use it yourself, by keyboard alone,** and at a phone's width in Portuguese, where words are longer.
4. **Take pictures and look at each one:** load `capture`. A picture that nobody opened proves nothing. Include the states you wrote down in step 1, not only the full one.
5. **Answer `bun run checklist screens`** from the pictures and the running app, never from the code.

In your report, say which states, sizes, themes and languages you looked at, and which you didn't.
