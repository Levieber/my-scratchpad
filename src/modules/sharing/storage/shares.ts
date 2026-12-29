// Share links: a note readable by anyone holding its token, without the API's.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import type { Fragment } from "effect/sql/Statement";

import type { ActivityLog } from "@/modules/activity/storage/activity";
import { decodeNote, NOTE_COLUMNS } from "@/modules/notes/storage/rows";
import type { ShareAddress } from "@/modules/sharing/domain/share-address";
import type { Note } from "@/shared/domain/domain";
import { SHARE_TOKEN } from "@/shared/domain/ids";
import { NoteNotFound, ShareExposed, ShareNotFound } from "@/shared/storage/errors";
import { nowIso, run } from "@/shared/storage/sql";

/**
 * How a link works. What a key leaves out is how links were before it, so a link made then keeps
 * working as it did, and one made by code that doesn't know the key is read right.
 */
const ShareOptions = Schema.Struct({
  /** `hash`: the link's secret follows `#`, unseen by hosts. Without it, it is in the path. */
  secret: Schema.optionalKey(Schema.Literal("hash")),
  /**
   * `standard`: its owner chose the path. A key of its own and not another `secret`, which code
   * that knows only `hash` couldn't read: it reads this one as the link in the path that it is.
   */
  address: Schema.optionalKey(Schema.Literal("standard")),
});
type ShareOptions = typeof ShareOptions.Type;

const OPTIONS: Record<ShareAddress, ShareOptions> = {
  private: { secret: "hash" },
  standard: { address: "standard" },
};

/** The address its owner chose; null for a link in the path that nobody chose to have there. */
export const addressOf = ({ secret, address }: ShareOptions): ShareAddress | null =>
  secret === "hash" ? "private" : (address ?? null);

const readOptions = Schema.decodeUnknownEffect(Schema.fromJsonString(ShareOptions));

/** A row's options read; one that doesn't decode means the database is corrupt. */
const decodeOptions = <Row extends { options: string }>({ options, ...row }: Row) =>
  Effect.map(Effect.orDie(readOptions(options)), (read) => ({ ...row, options: read }));

/** A share as stored, with its note's title; the server adds where it is read (sharing/server/shares.ts). */
export type ShareRow = {
  note_id: string;
  title: string;
  token: string;
  options: ShareOptions;
  created_at: string;
  via: string | null;
};

// 256 bits: a link can't be guessed, only handed over.
const mintToken = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

const SHARE_COLUMNS = "s.note_id, n.title, s.token, s.options, s.created_at, s.via";

type StoredShare = Omit<ShareRow, "options"> & { options: string };

export const makeShares = (sql: SqlClient.SqlClient, userId: string, activity: ActivityLog) => {
  const shareRow = (id: string) =>
    Effect.flatMap(
      sql<StoredShare>`SELECT ${sql.literal(SHARE_COLUMNS)} FROM shares s JOIN notes n ON n.id = s.note_id
                    WHERE s.note_id = ${id} AND n.owner_id = ${userId}`,
      ([row]) => (row ? Effect.asSome(decodeOptions(row)) : Effect.succeedNone),
    );

  const exists = (id: string) =>
    Effect.map(
      sql`SELECT 1 FROM notes WHERE id = ${id} AND owner_id = ${userId} AND deleted_at IS NULL`,
      (rows) => rows.length > 0,
    );

  const insert = (id: string, via: string | null, author: string, address: ShareAddress) =>
    Effect.gen(function* () {
      const now = yield* nowIso;
      yield* sql`INSERT INTO shares ${sql.insert({ note_id: id, token: mintToken(), options: JSON.stringify(OPTIONS[address]), created_at: now, via })}`;
      // Never store the share token in activity: it is a secret.
      yield* activity.append({ created_at: now, author, action: "note.share", target: id });
    });

  /** Gives a link the address asked for, its secret and those who hold it left as they are. */
  const readdress = (id: string, now: ShareAddress | null, to: ShareAddress, author: string) =>
    Effect.gen(function* () {
      if (now === to) return undefined;
      if (to === "private") return yield* new ShareExposed();
      yield* sql`UPDATE shares SET options = ${JSON.stringify(OPTIONS[to])} WHERE note_id = ${id}`;
      yield* activity.append({
        created_at: yield* nowIso,
        author,
        action: "note.share",
        target: id,
        detail: { address: to },
      });
      return undefined;
    });

  /** Revokes the links that `which` finds, and those they brought in. */
  const revoke = (id: string, which: Fragment, author: string) =>
    run(
      Effect.gen(function* () {
        if (!(yield* exists(id))) return yield* new NoteNotFound({ id });
        // Each is logged after those it brought in: undone newest first, a link is there again
        // before the ones that need it (storage/revert.ts).
        const revoked = yield* sql<{ note_id: string; via: string | null }>`
          WITH RECURSIVE ended(note_id, depth) AS (
            SELECT note_id, 0 FROM shares WHERE ${which}
            UNION ALL
            SELECT s.note_id, e.depth + 1 FROM shares s JOIN ended e ON s.via = e.note_id
          )
          SELECT s.note_id, s.via FROM ended e JOIN shares s ON s.note_id = e.note_id
          ORDER BY e.depth DESC, s.created_at, s.rowid`;
        if (!revoked.length) return undefined;
        yield* sql`DELETE FROM shares WHERE ${which}`;
        const now = yield* nowIso;
        for (const row of revoked)
          yield* activity.append({
            created_at: now,
            author,
            action: "note.unshare",
            target: row.note_id,
            detail: row.via === null ? null : { via: row.via },
          });
        return undefined;
      }).pipe(sql.withTransaction),
    );

  return {
    // The row id breaks a tie between shares made at the same moment, as a set is made.
    shares: run(
      Effect.flatMap(
        sql<StoredShare>`SELECT ${sql.literal(SHARE_COLUMNS)} FROM shares s JOIN notes n ON n.id = s.note_id
                      WHERE n.owner_id = ${userId} ORDER BY s.created_at, s.rowid`,
        (rows) => Effect.forEach(rows, decodeOptions),
      ),
    ),

    /** The note's share, if it has one; fails when there is no such note. */
    shareOf: (id: string) =>
      run(
        Effect.gen(function* () {
          if (!(yield* exists(id))) return yield* new NoteNotFound({ id });
          return yield* shareRow(id);
        }),
      ),

    /**
     * Shares the note, unless it is already (its link stays the same), and with it each of
     * `members` that exists and isn't shared yet, as brought in by it. A note shared on its own
     * stays that way. Answers each member's share by its id, and whether the note's own is new.
     * `address` is for the note's own link, new or not; those it brings in are private.
     */
    share: (
      id: string,
      members: readonly string[] = [],
      author = "human",
      address?: ShareAddress,
    ) =>
      run(
        Effect.gen(function* () {
          if (!(yield* exists(id))) return yield* new NoteNotFound({ id });
          const before = yield* shareRow(id);
          if (Option.isNone(before)) yield* insert(id, null, author, address ?? "private");
          else if (address) yield* readdress(id, addressOf(before.value.options), address, author);
          const shared = new Map<string, ShareRow>();
          for (const member of new Set(members)) {
            if (member === id || !(yield* exists(member))) continue;
            if (Option.isNone(yield* shareRow(member)))
              yield* insert(member, id, author, "private");
            shared.set(member, Option.getOrThrow(yield* shareRow(member)));
          }
          const share = Option.getOrThrow(yield* shareRow(id));
          return { share, members: shared, created: Option.isNone(before) };
        }).pipe(sql.withTransaction),
      ),

    /**
     * Gives the note's link a new secret, ending the old one, at `address`, or else the one its
     * owner chose: private when nobody did. The notes it brought in keep theirs, and it stays
     * brought in by another's if it was.
     */
    renewShare: (id: string, author = "human", address?: ShareAddress) =>
      run(
        Effect.gen(function* () {
          if (!(yield* exists(id))) return yield* new NoteNotFound({ id });
          const before = yield* shareRow(id);
          if (Option.isNone(before)) return yield* new ShareNotFound();
          const now = yield* nowIso;
          const chosen = address ?? addressOf(before.value.options) ?? "private";
          const options = JSON.stringify(OPTIONS[chosen]);
          yield* sql`UPDATE shares SET ${sql.update({ token: mintToken(), options, created_at: now })}
                     WHERE note_id = ${id}`;
          yield* activity.append({
            created_at: now,
            author,
            action: "note.share",
            target: id,
            detail: { renewed: true },
          });
          return Option.getOrThrow(yield* shareRow(id));
        }).pipe(sql.withTransaction),
      ),

    /** Revokes the note's link, and those it brought in. Succeeds when it had none. */
    unshare: (id: string, author = "human") => revoke(id, sql`note_id = ${id}`, author),

    /**
     * Revokes the links that the note's brought in, theirs included, and keeps its own. A note that
     * had a link already, its own or from another, stays shared. One keeps being brought in when
     * its link is asked for again: revoking the first then still ends all that it made public.
     */
    unshareAlong: (id: string, author = "human") => revoke(id, sql`via = ${id}`, author),

    /** The links of those of `notes` that are shared, by note id. */
    linksOf: (notes: readonly Pick<Note, "id">[]) =>
      run(
        Effect.gen(function* () {
          if (!notes.length) return new Map<string, Pick<ShareRow, "token" | "options">>();
          const rows = yield* sql<Pick<StoredShare, "note_id" | "token" | "options">>`
            SELECT s.note_id, s.token, s.options FROM shares s JOIN notes n ON n.id = s.note_id
            WHERE n.owner_id = ${userId} AND s.note_id IN ${sql.in(notes.map((n) => n.id))}`;
          const links = yield* Effect.forEach(rows, decodeOptions);
          return new Map(links.map((link) => [link.note_id, link]));
        }),
      ),
  };
};

/** Global public lookup by unguessable share token: returns the note and its owner's id. */
export const findSharedNote = (sql: SqlClient.SqlClient, token: string) =>
  run(
    Effect.gen(function* () {
      if (!SHARE_TOKEN.test(token)) return yield* new ShareNotFound();
      const rows =
        yield* sql`SELECT ${sql.literal(NOTE_COLUMNS)}, n.owner_id, s.options FROM shares s
                              JOIN notes n ON n.id = s.note_id WHERE s.token = ${token}`;
      const row = rows[0] as { owner_id: string; options: string } | undefined;
      if (!row) return yield* new ShareNotFound();
      const { options, ...rest } = yield* decodeOptions(row);
      return {
        note: yield* decodeNote(rest),
        ownerId: rest.owner_id,
        address: addressOf(options),
      };
    }),
  );
