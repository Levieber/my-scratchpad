// Views, each with the layout it is shown in.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import type { ViewSnapshot } from "@/modules/activity/domain/activity";
import type { ActivityLog } from "@/modules/activity/storage/activity";
import type { ArchiveView } from "@/modules/data/domain/archive";
import { mergeViewOptions } from "@/modules/views/domain/layouts";
import { KnownViewOptions, type NewView, View, type ViewPatch } from "@/shared/domain/domain";
import { ruled } from "@/shared/domain/rules";
import { InvalidViewOptions, ViewExists, ViewInTrash, ViewNotFound } from "@/shared/storage/errors";
import { freeId } from "@/shared/storage/free-id";
import { nowIso, run } from "@/shared/storage/sql";

// Options are a JSON object in one column; the rest of a row is already the API's shape.
const ViewRow = Schema.Struct({
  ...View.fields,
  options: Schema.fromJsonString(View.fields.options),
});
const decodeView = (row: unknown) => Effect.orDie(Schema.decodeUnknownEffect(ViewRow)(row));

/** A view as the trash lists it: as it was, and when it went there. */
export type TrashedViewRow = View & { deleted_at: string };

const checkKnown = Schema.decodeUnknownEffect(KnownViewOptions);

/**
 * `options` with `patch` merged in (mergeViewOptions, the rule every client shows), when the
 * options it touches read right. Only those: one a newer app wrote in a way this version can't
 * read mustn't stop an edit of anything else.
 */
const mergeOptions = (options: Record<string, unknown>, patch: Record<string, unknown>) =>
  Effect.gen(function* () {
    const merged = mergeViewOptions(options, patch);
    const touched = Object.fromEntries(
      Object.keys(patch).flatMap((key) => (key in merged ? [[key, merged[key]]] : [])),
    );
    // Checked, but stored as merged: the decoded copy would drop the options this version lacks.
    yield* Effect.catch(checkKnown(touched), (error) =>
      Effect.gen(function* () {
        const right = yield* readableOptions(touched);
        const wrong = Object.keys(touched).filter((key) => !(key in right));
        // The schema's own account of the shape stays for whoever writes the request.
        const said = { ...ruled("viewOptions", ...wrong), message: `options: ${error.message}` };
        return yield* new InvalidViewOptions({ said });
      }),
    );
    return merged;
  });

/** The options of an imported view that read right: a bad one is left out alone, like a bad item. */
const readableOptions = (options: Record<string, unknown>) =>
  Effect.filter(Object.entries(options), ([key, value]) =>
    Effect.isSuccess(checkKnown({ [key]: value })),
  ).pipe(Effect.map(Object.fromEntries<unknown>));

/** "Plans copy", else "Plans copy 2", …: the first of them not in `taken` (lowercase names). */
const freeCopyName = (name: string, taken: ReadonlySet<string>) => {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " copy" : ` copy ${n}`;
    // The name is cut, not the suffix, so a name at the 64-character limit still gets one.
    const candidate = name.slice(0, 64 - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
};

const settingsOf = ({ name, query, layout, options }: ViewSnapshot): ViewSnapshot => ({
  name,
  query,
  layout,
  options,
});

/** Whether two views would show the same: nothing between them to write or undo. */
export const sameSettings = (a: ViewSnapshot, b: ViewSnapshot) =>
  a.name === b.name &&
  a.query === b.query &&
  a.layout === b.layout &&
  JSON.stringify(a.options) === JSON.stringify(b.options);

export const makeViews = (sql: SqlClient.SqlClient, userId: string, activity: ActivityLog) => {
  const mine = sql`owner_id = ${userId}`;

  // Ignoring case, as the column's collation compares. A view in the trash keeps its name.
  const nameTaken = (name: string, except = "") =>
    Effect.map(
      sql<{ deleted_at: string | null }>`
        SELECT deleted_at FROM views WHERE ${mine} AND name = ${name} AND id != ${except}`,
      (rows) => (rows[0] ? (rows[0].deleted_at ? "trash" : "alive") : null),
    );

  /** Fails with ViewExists or ViewInTrash when another view has `name`. */
  const checkName = (name: string, except = "") =>
    Effect.flatMap(
      nameTaken(name, except),
      (taken): Effect.Effect<void, ViewExists | ViewInTrash> =>
        taken === "alive"
          ? Effect.fail(new ViewExists({ name }))
          : taken === "trash"
            ? Effect.fail(new ViewInTrash({ name }))
            : Effect.void,
    );

  /** The view `id` names, if it isn't in the trash. */
  const liveView = (id: string) =>
    Effect.gen(function* () {
      const [row] =
        yield* sql`SELECT * FROM views WHERE ${mine} AND id = ${id} AND deleted_at IS NULL`;
      if (!row) return yield* new ViewNotFound({ id });
      return yield* decodeView(row);
    });

  /** Every view's name, lowercase, the trash's too. */
  const takenNames = Effect.map(
    sql<{ name: string }>`SELECT name FROM views WHERE ${mine}`,
    (rows) => new Set(rows.map((r) => r.name.toLowerCase())),
  );

  /** Saves a new view, refused when another has its name. */
  const insertView = (view: View, author: string) =>
    Effect.gen(function* () {
      yield* checkName(view.name);
      yield* sql`INSERT INTO views ${sql.insert({
        ...view,
        owner_id: userId,
        options: JSON.stringify(view.options),
      })}`;
      yield* activity.append({
        created_at: view.created_at,
        author,
        action: "view.create",
        target: view.id,
      });
      return view;
    });

  /** A view's settings from now on, logged with those it had. */
  const writeSettings = (id: string, next: ViewSnapshot, current: ViewSnapshot, author: string) =>
    Effect.gen(function* () {
      yield* sql`UPDATE views SET ${sql.update({
        ...settingsOf(next),
        options: JSON.stringify(next.options),
      })} WHERE id = ${id} AND ${mine}`;
      yield* activity.append({
        created_at: yield* nowIso,
        author,
        action: "view.update",
        target: id,
        detail: { previous: settingsOf(current) },
      });
    });

  // Each view as decoded, beside when it went to the trash (null: it isn't there).
  const listViews = (where: string) =>
    Effect.flatMap(
      sql`SELECT * FROM views WHERE ${mine} AND ${sql.literal(where)} ORDER BY name`,
      (rows) =>
        Effect.forEach(rows, (row) =>
          Effect.map(decodeView(row), (view) => ({
            view,
            deleted_at: (row as { deleted_at: string | null }).deleted_at,
          })),
        ),
    );

  return {
    views: run(
      Effect.map(listViews("deleted_at IS NULL"), (rows) => rows.map((r): View => r.view)),
    ),

    /** The views in the trash, the latest deleted first. */
    trashedViews: run(
      Effect.map(listViews("deleted_at IS NOT NULL"), (rows) =>
        rows
          .map((r): TrashedViewRow => ({ ...r.view, deleted_at: r.deleted_at ?? "" }))
          .toSorted((a, b) => b.deleted_at.localeCompare(a.deleted_at)),
      ),
    ),

    /** Every view, those in the trash with when they went there, as an export with them reads them. */
    viewsWithTrash: run(
      Effect.map(listViews("1"), (rows) =>
        rows.map((r) => (r.deleted_at ? { ...r.view, deleted_at: r.deleted_at } : r.view)),
      ),
    ),

    /**
     * Fails with ViewExists when a view with this name (ignoring case) exists already, and with
     * ViewInTrash when it is a view in the trash's: never overwritten.
     */
    createView: (input: NewView, author = "human") =>
      run(
        Effect.gen(function* () {
          return yield* insertView(
            {
              id: yield* freeId(sql, "views"),
              name: input.name,
              query: input.query,
              layout: input.layout ?? null,
              options: yield* mergeOptions({}, input.options ?? {}),
              created_at: yield* nowIso,
            },
            author,
          );
        }).pipe(sql.withTransaction),
      ),

    /**
     * The view again, as a new one: its search, layout and options under `name`, or else the first
     * name no view has ("Plans copy", "Plans copy 2", …), ignoring case, the trash's
     * included. A name given that another view has is refused, as on create.
     */
    copyView: (id: string, name?: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const source = yield* liveView(id);
          return yield* insertView(
            {
              ...source,
              id: yield* freeId(sql, "views"),
              name: name ?? freeCopyName(source.name, yield* takenNames),
              created_at: yield* nowIso,
            },
            author,
          );
        }).pipe(sql.withTransaction),
      ),

    /** Changes only the fields in `patch`; its options merge into the view's (mergeViewOptions). */
    updateView: (id: string, patch: ViewPatch, author = "human") =>
      run(
        Effect.gen(function* () {
          const current = yield* liveView(id);
          const view: View = {
            ...current,
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.query !== undefined && { query: patch.query }),
            ...(patch.layout !== undefined && { layout: patch.layout }),
            options: yield* mergeOptions(current.options, patch.options ?? {}),
          };
          if (view.name !== current.name) yield* checkName(view.name, id);
          if (sameSettings(view, current)) return current;
          yield* writeSettings(id, view, current, author);
          return view;
        }).pipe(sql.withTransaction),
      ),

    /** Puts a view's settings back as they were (an undone change's `previous`), whole. */
    resetView: (id: string, settings: ViewSnapshot, author = "human") =>
      run(
        Effect.gen(function* () {
          const current = yield* liveView(id);
          if (settings.name !== current.name) yield* checkName(settings.name, id);
          yield* writeSettings(id, settings, current, author);
        }).pipe(sql.withTransaction),
      ),

    /**
     * A view from an export, with the id and date it had, in the trash if it was. A name already
     * taken (in the trash too) is left alone ("skipped"); an id already taken by another view is
     * replaced by a new one. A layout this server doesn't know is kept, as a newer one wrote it:
     * clients show it as the list.
     */
    importView: (
      view: ArchiveView,
      { author }: { author?: string } = {},
    ): Effect.Effect<{ outcome: "created" | "skipped"; id?: string }> =>
      run(
        Effect.gen(function* () {
          const name = view.name.trim().slice(0, 64);
          if (yield* nameTaken(name)) return { outcome: "skipped" as const };
          const idTaken = view.id
            ? (yield* sql`SELECT 1 FROM views WHERE id = ${view.id}`).length > 0
            : true;
          const now = yield* nowIso;
          const row: View = {
            id: view.id && !idTaken ? view.id : yield* freeId(sql, "views"),
            name,
            query: view.query.trim(),
            layout: view.layout ?? null,
            options: yield* readableOptions(view.options ?? {}),
            created_at: view.created_at ?? now,
          };
          yield* sql`INSERT INTO views ${sql.insert({
            ...row,
            owner_id: userId,
            options: JSON.stringify(row.options),
            deleted_at: view.deleted_at ?? null,
          })}`;
          if (author !== undefined)
            yield* activity.append({
              created_at: now,
              author,
              action: "view.create",
              target: row.id,
            });
          return { outcome: "created" as const, id: row.id };
        }).pipe(sql.withTransaction),
      ),

    /** Moves the view to the trash; it keeps its name there. */
    deleteView: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const now = yield* nowIso;
          const rows = yield* sql`UPDATE views SET deleted_at = ${now}
                                  WHERE ${mine} AND id = ${id} AND deleted_at IS NULL RETURNING id`;
          if (!rows.length) yield* new ViewNotFound({ id });
          else
            yield* activity.append({ created_at: now, author, action: "view.delete", target: id });
        }).pipe(sql.withTransaction),
      ),

    /** Takes the view out of the trash, as it was. Fails unless it is in the trash. */
    restoreView: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const [row] = yield* sql`UPDATE views SET deleted_at = NULL
                                   WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING *`;
          if (!row) return yield* new ViewNotFound({ id });
          yield* activity.append({
            created_at: yield* nowIso,
            author,
            action: "view.restore",
            target: id,
          });
          return yield* decodeView(row);
        }).pipe(sql.withTransaction),
      ),

    /** Deletes a view in the trash for good, which frees its name. Only from the trash. */
    purgeView: (id: string, author = "human") =>
      run(
        Effect.gen(function* () {
          const rows =
            yield* sql`DELETE FROM views WHERE ${mine} AND id = ${id} AND deleted_at IS NOT NULL RETURNING id`;
          if (!rows.length) yield* new ViewNotFound({ id });
          else
            yield* activity.append({
              created_at: yield* nowIso,
              author,
              action: "view.purge",
              target: id,
            });
        }).pipe(sql.withTransaction),
      ),
  };
};
