---
name: prototype
description: Agree on how a screen should look and work before it is built, with sketches a person can open and click. Use when asked to sketch, mock up, prototype or design a screen, to explore or compare directions, to redesign something whose new look isn't decided, or to make the pictures of an issue's Prototype section. Also use when a request says what a screen is for and not how it should look, and to turn a mockup or a picture someone made into a sketch in the app.
---

# Agree on a screen before building it

A sketch is there to get a decision, and is thrown away after it. It costs little, so that the person can say no to it. It uses the app's own components and made-up data, so that what they say yes to can be built.

**Is it decided already?** A change that follows a screen the app has needs no sketch: load `client-pwa` and build it.

## 1. Write down the question

1. **Say in one sentence what the person will decide** from the sketch, such as "do deleted notes come by date or by days left?". Whatever doesn't help to answer it stays out.
2. **Search the open issues,** by the screen's name and by what is wrong with it: `gh issue list --search "<words>"`. One may have decided a part already, and a sketch that doesn't know it asks the person twice. Say what you found, or that there was nothing.
3. **Open the screen as it is today,** or the nearest one to it, with made-up notes and on a phone's width too: `bun run dev`, or pictures of it (load `capture`). Its code doesn't show what is hard to see on it.
4. **Check that the app can do it,** before you draw. A sketch that shows a number nobody can work out gets a yes to something that can't be built. List each thing the screen shows or does, and look for what it needs:
   - **The control:** on `/_dev/components`, with the states this screen needs. Try it with this screen's worst case, such as 300 choices or a very long name.
   - **The data and the actions:** a route that gives or does it, in `src/modules/docs/server/api/openapi.ts`. Call it on `bun run dev` with made-up notes: a field that is there may be empty, cut at a limit or in another order than the screen needs.
   - **Who and where:** an account that may not do it, a phone without a connection, and many more notes than the sample has.

   **For what is missing, propose how to fix it:** the smallest change that is enough, where it goes (a new option of a control, a field, a route, a rule in `domain/`), what else it changes, such as the other clients or what is saved, and whether it is small or a piece of work of its own. Say also what the screen could be without it. Mark it as new in the sketch's description, and don't build it yet: the person decides on it together with the screen.

5. **Choose the way:**
   - **The direction is open** (what comes first, how it is grouped, how it feels): section 2, then 3.
   - **The direction is given:** the screen stays and a part of it changes, such as a row or a button, or the person said how a new one works: section 3, with one sketch. When there are two or three ways to draw that part, put them one under the other in it, with the same data.

## 2. When the direction is open

**First ask, in one round,** only what the request, the issues and the app don't answer: who uses it and when, what they must see first, what it must not become. Give your own answer to each, so that the person can just agree. **Stop and wait.** Nothing to ask? Say what you assumed, and go on.

**Then make two directions,** before you polish either. With one sketch, people discuss its details. With two, they choose.

- **They differ in what comes first, how things are grouped or how one moves through them.** Two colors or two spacings of the same screen are one direction. Write a line for each: "this one bets that…". If the two lines say the same, start one again.
- **Both are true and equally finished,** with the same data, or the better drawn one wins.
- **Make them in the app** (section 3), each at its own address. A generated picture is for when the person asks for one, or for a look that today's components can't show: "Make a picture" below.

**Show both, and stop.** Give each one's address and pictures, its bet, what it is worse at, what the app lacks for it, and which one you would choose and why. Wait for the person to choose, mix them or ask for another. Then make one final sketch of what they chose: a mix is a new design, and hasn't been seen yet.

## 3. Make the sketch

1. **Work in a worktree and a branch of its own,** as for any change (`git worktree add .worktrees/<branch> -b <branch> origin/main`, then `bun install`).
2. **Start from `src/app/ui/components/dev/prototypes/starter.tsx`:** copy it beside itself under the sketch's name, and add it to `registry.ts` in the same folder. It then opens at `/_dev/prototypes/<name>`, under `bun run dev`. These pages are never in what is released.
3. **Use the app's components,** from `src/shared/ui/components/`, seen in use on `/_dev/components`. For which control to use, how it is named and how it fits a phone, load `client-pwa` now. A control the app doesn't have is a part of the decision: say so.
4. **Make up the data, and make it hard:** a very long title, many tags, one item, none. Never copy a real note, a real name or a token, and never call the API.
5. **Name its states,** so that the person and a picture can open each one. Draw those that the decision changes, and always the empty one. List them in the sketch's entry in `registry.ts`, the usual one first, and draw the one that comes in as `state`:

   ```tsx
   // registry.ts has: states: ["full", "empty"]
   export function TripsPrototype({ bare = false, state = "full" }: PrototypeProps) {
     const trips = state === "empty" ? [] : TRIPS;
     return <TripList bare={bare} trips={trips} />;
   }
   ```

   It opens at `/_dev/prototypes/<name>?state=empty`. Take nothing else from the address: the page of section 4 has none.

6. **Make what the decision is about work:** a filter filters, a row that is deleted goes. What only looks as if it works says so when it is pressed.
7. **Keep it small.** Leave out what the decision doesn't touch, and stop when the person can decide. A sketch with more code than the screen would have is being built, not sketched.
8. **Check it:** `bun test test/shared/ui/styles.test.ts test/architecture.test.ts test/app/ui/dev-workbench.test.tsx && bun run lint`. Then commit it on its branch, so that it isn't lost while the person decides.

## 4. Look at it, then show it

1. **Use it yourself:** press everything, in every state, on a phone's width, in light and in dark. English is enough for a sketch, but try the longest labels in Portuguese, where words are longer.
2. **Take pictures and open each one:** load `capture`. `?bare=1` leaves out the frame around the sketch (`/_dev/prototypes/<name>?bare=1&state=empty`). The sizes are in `checklists/screens.toml`: a phone and a computer at least, and the widest when the layout changes.
3. **Compare it with what was approved,** when it follows a picture or an earlier sketch: both side by side, at the same size. Fix what differs, or say why it does.
4. **Make it a page to click:** `bun run prototype:page <name>...` writes one HTML file, with buttons for each sketch, state and theme. Name both directions to have them in one page. The person can then decide without this worktree or a server. Open the file and press through it once.
5. **Show it, and stop.** Keep it short enough to answer in a minute:
   - the question, and your answer to it;
   - the two to four pictures that decide it, and the folder that has the others;
   - the page to click: its link in the pull request, or the whole path of the file when there is none yet, and an offer to open a draft pull request with it;
   - what the app doesn't support yet, each with the fix you propose and its size, or that it supports all of it;
   - what the sketch doesn't show, such as loading, a failure, being offline, or the keyboard;
   - what of section 1 you didn't do.

**Nothing is built until the person says yes to this sketch.** An answer to a question, or silence, isn't a yes.

**Where to show it, when it isn't only here:**

- **In an issue:** show the text and the pictures first. After a yes, `bun run upload:images --issue <n> <png>...` prints what to paste under `## Prototype`, which starts with "A sketch with sample data, not the final design." The repository's readers see it, so look at each picture once more.
- **In a draft pull request:** the sketch is committed on its branch. Publish the page (`bun run pr:artifact <pr> <file.html>`), and the pictures in a file of their own (`<file.md>`), and link both in the description. Publish again under the same name when the sketch changes. Push only when asked to.

## 5. After the yes

1. **Write down what was decided and why,** in the issue (show the text first), or in the plan when there is none: the choice, what was turned down, and what is still open. The sketch will be gone.
2. **Build it as new work:** load `ship-change`, then `client-pwa`. What the app lacked comes first, in a pull request of its own when it is useful without the screen: load `architecture` for a route or a field. Take the structure, the grouping and the words from the sketch, not its code, which has no failures, no languages and no real data.
3. **Put the real screen beside the sketch** before the pull request, and say what differs.
4. **Delete the sketch before anything is merged:** its files and its lines in `registry.ts`, and leave the starter. `git diff --stat origin/main -- src/app/ui/components/dev/prototypes` then prints nothing.

**Turned down?** Say why in the issue, so that nobody draws it again, and ask before you delete the branch.

## Make a picture

For a direction, when the person wants to see one before anything is made in the app.

- **Use the image generator you have.** Without one, write the whole prompt for the person to use where they like, and wait for the files. Never sign in for them, copy cookies or get past a login.
- **What you send leaves this computer.** Attach only a screenshot made with made-up notes.
- **Say in the prompt:** the screen and the device, with its size in pixels; the language; the screenshot as the look to follow, with no new theme; what comes first and how it is grouped; and every heading, label, button and sample item, word for word. Leave none for the generator to invent.
- **Both directions get the same prompt,** except for the layout.
- **Read every word in the picture** and compare it with the list from section 1. Generators make up buttons and numbers.
- **A picture shows one state at one size.** Make one for a phone too, say what neither shows, and then make the chosen one in the app (section 3), where the tokens and the components decide the colors and the sizes. Never cut a piece out of the picture to use in the app.
