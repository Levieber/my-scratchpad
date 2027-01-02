// What each tool does: a call to the HTTP API, through the same Client the CLI uses.
import * as Effect from "effect/Effect";

import { ApiError, Client } from "@/client/client";
import { submitForm } from "@/client/forms";
import { type Origin, originOf } from "@/modules/access/domain/author";
import { sessionsOf } from "@/modules/activity/domain/activity";
import { componentsIndex } from "@/modules/blocks/domain/components";
import { sameTitle } from "@/modules/notes/domain/links";
import type { PartAsked } from "@/modules/notes/domain/parts";
import { revisionContent } from "@/modules/notes/domain/revisions";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { queryProblems } from "@/modules/search/domain/query-problems";
import type { AnsweredNote, ListedNote } from "@/shared/domain/domain";

import { keptApart } from "./apart";
import { modelApart, reporting, worded } from "./calls";
import { LONG_NOTE_CHARS, Notes, UPDATED_LINKS_SHOWN } from "./tools";

// Links an agent writes name their notes by id, so a rename leaves them pointing at them.
const byId = { links: "id" } as const;

// Keep list output compact; full bodies only via scratchpad_get.
const summary = (n: ListedNote) => ({
  id: n.id,
  title: n.title,
  tags: n.tags,
  ...(n.progress.total > 0 && { progress: n.progress }),
  ...(n.parent_id && { parent_id: n.parent_id }),
  ...(n.space_id && { space_id: n.space_id }),
  ...(n.subpages > 0 && { subpages: n.subpages }),
  ...(n.computed && { computed: n.computed }),
  author: n.author,
  ...knownOrigin(originOf(n)),
  updated_at: n.updated_at,
  chars: n.body.length,
  preview: n.body.length > 200 ? n.body.slice(0, 200) + "…" : n.body,
});

/** The same, without what isn't known of where it came from: an old log says nothing of it. */
const knownOrigin = <T extends Partial<Origin>>({ client, caller, model, ...rest }: T) => ({
  ...rest,
  ...(client && { client }),
  ...(caller && { caller }),
  ...(model && { model }),
});

/**
 * A note, or what an agent can choose from when it is long: told only after it has the whole text,
 * it would have paid for it. The words of `next` are ours alone, never the note's.
 */
const readNote = (
  client: Client["Service"],
  {
    id: given,
    link,
    full,
    ...asked
  }: PartAsked & { id?: string | undefined; link?: string | undefined; full?: boolean | undefined },
) =>
  Effect.gen(function* () {
    // Without a link there is an id: apart.ts refuses a call with neither.
    const id = link === undefined ? given! : (yield* client.linked(link)).id;
    const wantsPart = Object.values(asked).some((value) => value !== undefined);
    if (wantsPart) {
      const { left_out, ...part } = yield* client.part(id, {
        ...asked,
        max_chars: LONG_NOTE_CHARS,
      });
      return {
        ...part,
        ...(left_out && {
          left_out: {
            ...left_out,
            next: `Call again with the same arguments and from_char: ${left_out.from_char}. If \`updated_at\` is another by then, start over.`,
          },
        }),
      };
    }
    const note = yield* client.get(id);
    if (full || note.body.length <= LONG_NOTE_CHARS) return note;
    // An older server has no outline: the whole note is what it can answer.
    const outline = yield* Effect.catchIf(
      client.outline(id),
      (e) => e.code === "notFound",
      () => Effect.succeed(undefined),
    );
    if (!outline) return note;
    return {
      ...outline,
      ...(note.problems?.length > 0 && { problems: note.problems }),
      left_out: {
        chars: outline.chars,
        ...outline.left_out,
        next: "The text isn't here. Call again with `section` (a name in `sections`) or `lines`, or with `full` for all of it.",
      },
    };
  });

/**
 * What a change to a note answers: what the next call needs, and what to fix. The agent just sent
 * the text, or can read it, and would pay for a long one again on every turn after this.
 */
const saved = ({ id, title, updated_at, problems }: AnsweredNote) => ({
  id,
  title,
  updated_at,
  ...(problems?.length > 0 && { problems }),
});

/**
 * Why the links to a renamed note weren't rewritten. The rename itself is saved, and calling again
 * finds the title already changed, so an agent told only of the failure would leave them broken.
 */
const linksLeft = (error: ApiError, from: string, { id, title, updated_at }: AnsweredNote) =>
  new ApiError({
    status: error.status,
    requestId: error.requestId,
    message: `The note was saved as "${title}" (updated_at ${updated_at}), but the [[${from}]] links in other notes may still have the old title: ${error.code === "noteChanged" ? "it changed again meanwhile" : error.message}. Calling again won't rewrite them. Find them with scratchpad_search, and change each with scratchpad_replace to [[${id}|${title}]].`,
  });

/** What is wrong with a search, when anything is. */
const told = (query = "") => {
  const problems = queryProblems(query);
  return problems.length ? { problems } : {};
};

/** The view of that name (case and outer spaces aside) in a list, or a 404 naming the tool that lists them. */
const named = <V extends { name: string }>(views: readonly V[], name: string, where: string) => {
  const view = views.find((v) => v.name.toLowerCase() === name.trim().toLowerCase());
  return view
    ? Effect.succeed(view)
    : Effect.fail(
        new ApiError({
          status: 404,
          code: "viewNotFound",
          message: `No view named "${name}" (${where} lists them).`,
        }),
      );
};

/** The note tools, the same over stdio and over HTTP. */
export const Handlers = Notes.toLayer(
  Effect.map(Client, (client) =>
    Notes.of({
      scratchpad_search: ({
        query,
        tags,
        author,
        client: from,
        caller,
        model,
        parent,
        space,
        pages,
        records,
        limit,
        offset,
        sort,
        tz,
        formula,
        input,
      }) =>
        Effect.map(
          client.list({
            q: query,
            tag: tags,
            author,
            client: from,
            caller,
            model,
            parent,
            space,
            pages,
            records,
            sort,
            tz,
            formula,
            input,
            limit: limit ?? 20,
            offset,
          }),
          (notes) => ({ notes: notes.map(summary), ...told(query) }),
        ),
      scratchpad_count: ({ query, tags, ...filters }) =>
        Effect.map(client.count({ q: query, tag: tags, ...filters }), (counted) => ({
          ...counted,
          ...told(query),
        })),
      scratchpad_totals: ({ query, total, group, tz, formula, input, sort }) =>
        Effect.map(
          client.totals({ q: query, total, group, tz, formula, input, sort }),
          (answer) => ({ ...answer, ...told(query) }),
        ),
      scratchpad_get: (args) => readNote(client, args),
      scratchpad_links: ({ id }) =>
        Effect.all(
          {
            backlinks: Effect.map(client.backlinks(id), (notes) => notes.map(summary)),
            links: client.links(id),
          },
          { concurrency: 2 },
        ),
      scratchpad_files: ({ note }) => client.files({ note }),
      scratchpad_create: (input) => Effect.map(client.create(input, byId), saved),
      scratchpad_append: ({ id, text, if_match }) =>
        Effect.map(client.append(id, text, { ifMatch: if_match, ...byId }), saved),
      scratchpad_update: ({ id, if_match, update_links, ...patch }) =>
        update_links
          ? Effect.gen(function* () {
              const before = yield* client.get(id);
              const updated = yield* client.update(id, patch, { ifMatch: if_match, ...byId });
              const linked = !sameTitle(before.title, updated.title)
                ? yield* client
                    .renameLinks(id, before.title, { ifMatch: updated.updated_at })
                    .pipe(Effect.mapError((e) => linksLeft(e, before.title, updated)))
                : [];
              const more = linked.length - UPDATED_LINKS_SHOWN;
              return {
                ...saved(updated),
                updated_links: linked
                  .slice(0, UPDATED_LINKS_SHOWN)
                  .map((n) => ({ id: n.id, title: n.title })),
                ...(more > 0 && {
                  left_out: {
                    notes: more,
                    next: "Their links are rewritten too. scratchpad_links lists every note that links to this one.",
                  },
                }),
              };
            })
          : Effect.map(client.update(id, patch, { ifMatch: if_match, ...byId }), saved),
      scratchpad_replace: ({ id, edits, if_match }) =>
        Effect.map(client.replace(id, edits, { ifMatch: if_match, ...byId }), saved),
      scratchpad_history: ({ id, limit }) =>
        Effect.map(client.revisions(id, { limit: limit ?? 20 }), (revisions) => ({
          revisions: revisions.map(knownOrigin),
        })),
      scratchpad_property_history: ({ id, name, limit, ...q }) =>
        Effect.map(client.propertyHistory(id, name, { ...q, limit: limit ?? 20 }), (changes) => ({
          changes,
        })),
      scratchpad_revision: ({ id, rev }) => client.revision(id, rev),
      scratchpad_restore_revision: ({ id, rev, if_match }) =>
        Effect.flatMap(client.revision(id, rev), (r) =>
          Effect.map(client.update(id, revisionContent(r), { ifMatch: if_match }), saved),
        ),
      scratchpad_diff: ({ id, ...q }) => client.diff(id, q),
      scratchpad_activity: ({ limit, ...filters }) =>
        Effect.map(client.activity({ ...filters, limit: limit ?? 20 }), (entries) => ({
          sessions: sessionsOf(entries).map((session) => ({
            ...knownOrigin(session),
            entries: session.entries.map(knownOrigin),
          })),
        })),
      scratchpad_delete: ({ id, if_match }) =>
        Effect.as(client.delete(id, { ifMatch: if_match }), {
          deleted: id,
          restorable_for_days: TRASH_DAYS,
        }),
      scratchpad_restore: ({ id }) => Effect.map(client.restore(id), saved),
      scratchpad_trash: () => client.trash(),
      scratchpad_tags: () => Effect.map(client.tags(), (tags) => ({ tags })),
      scratchpad_properties: () =>
        Effect.map(client.properties(), (properties) => ({ properties })),
      scratchpad_components: ({ name }) =>
        name === undefined
          ? Effect.map(client.components(), componentsIndex)
          : client.component(name),
      scratchpad_docs: ({ query, page, lang }) =>
        page === undefined
          ? Effect.map(client.docs({ q: query, lang }), (pages) => ({ pages }))
          : client.docsPage(page, lang),
      scratchpad_try: ({ tz, ...input }) => client.playground(input, tz),
      scratchpad_submit_form: ({ note, answers, form, tz }) =>
        Effect.map(submitForm(client, note, answers, { form, tz }), (done) =>
          done.ok ? { ...done, note: saved(done.note) } : done,
        ),
      scratchpad_spaces: () => Effect.map(client.spaces(), (spaces) => ({ spaces })),
      scratchpad_templates: () => Effect.map(client.templates(), (templates) => ({ templates })),
      scratchpad_recurring: () => Effect.map(client.recurring(), (recurring) => ({ recurring })),
      scratchpad_onboarding: () => client.onboarding(),
      scratchpad_starter_notes: ({ lang }) => client.addStarterNotes(lang),
      scratchpad_pins: () => Effect.map(client.pins(), (notes) => ({ notes: notes.map(summary) })),
      scratchpad_pin: ({ id }) => Effect.as(client.pin(id), { pinned: id }),
      scratchpad_unpin: ({ id }) => Effect.as(client.unpin(id), { unpinned: id }),
      scratchpad_views: () => Effect.map(client.views(), (views) => ({ views })),
      scratchpad_save_view: (view) => client.createView(view),
      scratchpad_update_view: ({ name, new_name, ...patch }) =>
        Effect.flatMap(
          Effect.flatMap(client.views(), (views) => named(views, name, "scratchpad_views")),
          (view) => client.updateView(view.id, { name: new_name, ...patch }),
        ),
      scratchpad_duplicate_view: ({ name, new_name }) =>
        Effect.flatMap(
          Effect.flatMap(client.views(), (views) => named(views, name, "scratchpad_views")),
          (view) => client.copyView(view.id, new_name),
        ),
      scratchpad_delete_view: ({ name }) =>
        Effect.gen(function* () {
          const view = yield* named(yield* client.views(), name, "scratchpad_views");
          yield* client.deleteView(view.id);
          return { deleted: view.name, restorable_for_days: TRASH_DAYS };
        }),
      scratchpad_restore_view: ({ name }) =>
        Effect.flatMap(
          Effect.flatMap(client.trash(), (trash) => named(trash.views, name, "scratchpad_trash")),
          (view) => client.restoreView(view.id),
        ),
      scratchpad_share_preview: ({ id, tz }) => client.sharePreview(id, tz),
      scratchpad_share: ({ id, tz, ...asked }) => client.share(id, { ...asked, tz }),
      scratchpad_renew_share: ({ id, address }) => client.renewShare(id, address),
      scratchpad_unshare: ({ id, only_along }) =>
        only_along
          ? Effect.as(client.unshareAlong(id), { unshared_along: id })
          : Effect.as(client.unshare(id), { unshared: id }),
      scratchpad_shares: () => Effect.map(client.shares(), (shares) => ({ shares })),
    }),
  ).pipe(Effect.map(modelApart), Effect.map(keptApart), Effect.map(worded), Effect.map(reporting)),
);
