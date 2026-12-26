import { describe, expect, test } from "bun:test";

import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as SqlClient from "effect/sql/SqlClient";

import { MIGRATIONS, migrate, migrateWith } from "@/app/storage/migrations";
import { sqlite } from "@/app/storage/sqlite";

const ids = MIGRATIONS.map((m) => m.id);

// Each test gets a fresh, empty database; `sql` is its client.
const onFreshDb = <A, E>(
  f: (sql: SqlClient.SqlClient) => Effect.Effect<A, E, SqlClient.SqlClient>,
) =>
  Effect.runPromise(
    Effect.flatMap(SqlClient.SqlClient, f).pipe(
      Effect.provide(SqliteClient.layer({ filename: ":memory:" })),
    ),
  );

const applied = (sql: SqlClient.SqlClient) =>
  Effect.map(sql<{ id: string }>`SELECT id FROM schema_migrations ORDER BY id`, (rows) =>
    rows.map((r) => r.id),
  );

const before = (id: string) => migrateWith(MIGRATIONS.filter((m) => m.id < id));

describe("migrations", () => {
  test("a fresh database runs every migration once", async () => {
    const [first, second, recorded] = await onFreshDb((sql) =>
      Effect.all([migrate, migrate, applied(sql)]),
    );
    expect(first).toEqual(ids);
    expect(second).toEqual([]);
    expect(recorded).toEqual(ids);
  });

  test("ids are unique", () => {
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a database from before schema_migrations is adopted, keeping its notes", async () => {
    // The schema the app created before named migrations existed (tables + FTS, no index).
    const [ran, count, index] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        for (const m of MIGRATIONS.slice(0, 2)) for (const s of m.statements) yield* sql.unsafe(s);
        yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at)
                   VALUES ('old', 'Old note', 'still searchable', 'x', 'x')`;
        return [
          yield* migrate,
          yield* sql`SELECT COUNT(*) AS n FROM notes`,
          yield* sql`SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'notes_order'`,
        ] as const;
      }),
    );
    expect(ran).toEqual(ids);
    expect(count).toEqual([{ n: 1 }]);
    expect(index).toEqual([{ name: "notes_order" }]);
  });

  test("0004 marks checklist and principles notes as reference, keeping their tags", async () => {
    const rows = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0004");
        const insert = (id: string, title: string, tags: string) =>
          sql`INSERT INTO notes (id, title, tags, created_at, updated_at)
              VALUES (${id}, ${title}, ${tags}, 'x', 'x')`;
        yield* insert("c", "SEO checklist", '["seo","checklist"]');
        yield* insert("p", "Working principles", '["principles","agents"]');
        yield* insert("t", "Tasks", '["tasks"]');
        yield* before("0005");
        return yield* sql`SELECT id, kind, tags FROM notes ORDER BY id`;
      }),
    );
    expect(rows).toEqual([
      { id: "c", kind: "reference", tags: '["seo","checklist"]' },
      { id: "p", kind: "reference", tags: '["principles","agents"]' },
      { id: "t", kind: "note", tags: '["tasks"]' },
    ]);
  });

  test("0016 tags every reference `reference`, in the trash too, changing nothing else", async () => {
    const [rows, found, revisions] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0016");
        const insert = (id: string, kind: string, tags: string, deleted: string | null = null) =>
          sql`INSERT INTO notes (id, title, body, tags, kind, created_at, updated_at, deleted_at)
              VALUES (${id}, ${id}, 'text', ${tags}, ${kind}, 'c', 'u', ${deleted})`;
        yield* insert("a", "reference", '["seo"]');
        yield* insert("b", "reference", '["reference","seo"]');
        yield* insert("c", "reference", "[]", "d");
        yield* insert("d", "note", '["tasks"]');
        yield* sql`INSERT INTO note_revisions (note_id, title, body, tags, kind, author, updated_at)
                   VALUES ('a', 'a', 'text', '["seo"]', 'reference', 'human', 'u')`;
        yield* migrate;
        return [
          yield* sql`SELECT id, kind, tags, updated_at, deleted_at FROM notes ORDER BY id`,
          yield* sql`SELECT n.id FROM notes n JOIN notes_fts f ON f.rowid = n.rowid
                     WHERE notes_fts MATCH 'reference' ORDER BY n.id`,
          // A revision is history as it was written; reading it adds the tag (notes/domain/reference.ts).
          yield* sql`SELECT tags, kind FROM note_revisions`,
        ] as const;
      }),
    );
    expect(rows).toEqual([
      {
        id: "a",
        kind: "reference",
        tags: '["seo","reference"]',
        updated_at: "u",
        deleted_at: null,
      },
      {
        id: "b",
        kind: "reference",
        tags: '["reference","seo"]',
        updated_at: "u",
        deleted_at: null,
      },
      { id: "c", kind: "reference", tags: '["reference"]', updated_at: "u", deleted_at: "d" },
      { id: "d", kind: "note", tags: '["tasks"]', updated_at: "u", deleted_at: null },
    ]);
    expect(found).toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(revisions).toEqual([{ tags: '["seo"]', kind: "reference" }]);
  });

  test("0005 starts every note's history with its current state", async () => {
    const rows = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0005");
        const insert = (...[id, title, body, author, created, updated]: string[]) =>
          sql`INSERT INTO notes (id, title, body, author, created_at, updated_at)
              VALUES (${id}, ${title}, ${body}, ${author}, ${created}, ${updated})`;
        yield* insert("a", "Log", "one\ntwo\nthree", "claude-code", "2026-01-01", "2026-01-02");
        yield* insert("b", "Empty", "", "human", "2026-01-03", "2026-01-03");
        yield* migrate;
        return yield* sql`SELECT note_id, body, author, updated_at, added, removed
                          FROM note_revisions ORDER BY id`;
      }),
    );
    expect(rows).toEqual([
      {
        note_id: "a",
        body: "one\ntwo\nthree",
        author: "claude-code",
        updated_at: "2026-01-02",
        added: 3,
        removed: 0,
      },
      { note_id: "b", body: "", author: "human", updated_at: "2026-01-03", added: 0, removed: 0 },
    ]);
  });

  test("0007 drops the pinned column and keeps the notes, newest first", async () => {
    const [columns, order, found] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0007");
        yield* sql`INSERT INTO notes (id, title, body, pinned, created_at, updated_at)
                   VALUES ('a', 'Pinned old', 'x', 1, '2026-01-01', '2026-01-01')`;
        yield* sql`INSERT INTO notes (id, title, body, pinned, created_at, updated_at)
                   VALUES ('b', 'Newer', 'y', 0, '2026-01-02', '2026-01-02')`;
        yield* migrate;
        const columnRows = yield* sql<{ name: string }>`PRAGMA table_info(notes)`;
        const noteOrder = yield* sql`SELECT id FROM notes ORDER BY updated_at DESC`;
        // The search index still follows writes after the table was altered.
        yield* sql`UPDATE notes SET body = 'findme' WHERE id = 'a'`;
        const matches = yield* sql`SELECT rowid FROM notes_fts WHERE notes_fts MATCH 'findme'`;
        return [columnRows.map((c) => c.name), noteOrder, matches] as const;
      }),
    );
    expect(columns).not.toContain("pinned");
    expect(order).toEqual([{ id: "b" }, { id: "a" }]);
    expect(found).toHaveLength(1);
  });

  test("views saved before layouts leave theirs to the device, with no options", async () => {
    const rows = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0010");
        yield* sql`INSERT INTO views (id, name, query, created_at) VALUES ('v', 'Todo', '#todo', 'x')`;
        yield* migrate;
        return yield* sql`SELECT layout, options FROM views`;
      }),
    );
    expect(rows).toEqual([{ layout: null, options: "{}" }]);
  });

  test("0012 drops the hook selections a database kept, and nothing else", async () => {
    const [tables, notes] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0012");
        yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at)
                   VALUES ('a', 'Rules', 'x', '2026-01-01', '2026-01-01')`;
        yield* sql`INSERT INTO hook_selections (hook, scope, query, include, note_limit, updated_at, updated_by)
                   VALUES ('review', '', NULL, '["a"]', 100, '2026-01-01', 'human')`;
        yield* migrate;
        const tableRows = yield* sql<{
          name: string;
        }>`SELECT name FROM sqlite_master WHERE type = 'table'`;
        return [tableRows.map((t) => t.name), yield* sql`SELECT id FROM notes`] as const;
      }),
    );
    expect(tables).not.toContain("hook_selections");
    expect(notes).toEqual([{ id: "a" }]);
  });

  test("0015 adds the activity table with reviewed_at and backfills nothing", async () => {
    const [columns, count] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0015");
        yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at)
                   VALUES ('pre', 'Pre-existing', 'body', '2026-01-01', '2026-01-01')`;
        yield* migrate;
        const cols = yield* sql<{ name: string }>`PRAGMA table_info(activity)`;
        const rows = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM activity`;
        return [cols.map((c) => c.name), rows[0]?.n] as const;
      }),
    );
    expect(columns).toEqual([
      "id",
      "created_at",
      "author",
      "action",
      "target",
      "detail",
      "reviewed_at",
      "client",
      "caller",
      "model",
      "owner_id",
    ]);
    expect(count).toBe(0);
  });

  test("0019 records no origin for what was written before it, and keeps every sign-in", async () => {
    const read = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0019");
        yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at)
                   VALUES ('pre', 'Pre', 'body', '2026-01-01', '2026-01-01')`;
        yield* sql`INSERT INTO note_revisions (note_id, title, body, tags, kind, author, updated_at)
                   VALUES ('pre', 'Pre', 'body', '[]', 'note', 'human', '2026-01-01')`;
        yield* sql`INSERT INTO activity (created_at, author, action, target)
                   VALUES ('2026-01-01', 'human', 'note.create', 'pre')`;
        yield* sql`INSERT INTO oauth_grants (id, client_id, scopes, as_human, created_at, last_used_at)
                   VALUES ('g', 'c', '[]', 1, '2026-01-01', '2026-01-01')`;
        yield* migrate;
        return [
          yield* sql`SELECT author, client, caller, model FROM notes`,
          yield* sql`SELECT author, client, caller, model FROM note_revisions`,
          yield* sql`SELECT author, client, caller, model FROM activity`,
          yield* sql`SELECT as_human, author, caller, allowed_clients FROM oauth_grants`,
        ];
      }),
    );
    const none = { author: "human", client: null, caller: null, model: null };
    expect(read).toEqual([
      [none],
      [none],
      [none],
      [{ as_human: 1, author: null, caller: null, allowed_clients: null }],
    ]);
  });

  test("0020 seeds admin/member roles, assigns existing data to owner, and scopes view names per user", async () => {
    const read = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0020");
        yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at)
                   VALUES ('n1', 'Mine', 'body', '2026-01-01', '2026-01-01')`;
        yield* sql`INSERT INTO views (id, name, query, created_at)
                   VALUES ('v1', 'Inbox', '#inbox', '2026-01-01')`;
        yield* sql`INSERT INTO activity (created_at, author, action, target)
                   VALUES ('2026-01-01', 'human', 'note.create', 'n1')`;
        yield* sql`INSERT INTO sessions (id, token_hash, user_agent, created_at, last_used_at)
                   VALUES ('s1', 'h1', 'ua', '2026-01-01', '2026-01-01')`;
        yield* sql`INSERT INTO oauth_grants (id, client_id, scopes, as_human, created_at, last_used_at)
                   VALUES ('g1', 'c1', '[]', 1, '2026-01-01', '2026-01-01')`;
        yield* migrate;

        yield* sql`INSERT INTO users (id, name, role_id, created_at)
                   VALUES ('u2', 'Friend', 'member', '2026-01-02')`;
        yield* sql`INSERT INTO views (id, name, query, created_at, owner_id)
                   VALUES ('v2', 'Inbox', '#friend', '2026-01-02', 'u2')`;

        return {
          roles: yield* sql`SELECT id, position FROM roles ORDER BY position DESC`,
          users: yield* sql`SELECT id, role_id FROM users ORDER BY id`,
          notes: yield* sql`SELECT id, owner_id FROM notes`,
          views: yield* sql`SELECT id, name, owner_id FROM views ORDER BY id`,
          activity: yield* sql`SELECT target, owner_id FROM activity`,
          sessions: yield* sql`SELECT id, owner_id FROM sessions`,
          grants: yield* sql`SELECT id, owner_id FROM oauth_grants`,
        };
      }),
    );
    expect(read.roles).toEqual([
      { id: "admin", position: 100 },
      { id: "member", position: 10 },
    ]);
    expect(read.users).toEqual([
      { id: "owner", role_id: "admin" },
      { id: "u2", role_id: "member" },
    ]);
    expect(read.notes).toEqual([{ id: "n1", owner_id: "owner" }]);
    expect(read.views).toEqual([
      { id: "v1", name: "Inbox", owner_id: "owner" },
      { id: "v2", name: "Inbox", owner_id: "u2" },
    ]);
    expect(read.activity).toEqual([{ target: "n1", owner_id: "owner" }]);
    expect(read.sessions).toEqual([{ id: "s1", owner_id: "owner" }]);
    expect(read.grants).toEqual([{ id: "g1", owner_id: "owner" }]);
  });

  test("0026 leaves every link made before it as it was, on any account", async () => {
    const shares = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0026");
        yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   SELECT 'other', 'other', 'Other', 'x', id, '2026-01-01' FROM roles LIMIT 1`;
        for (const [id, owner] of [
          ["mine", "owner"],
          ["theirs", "other"],
        ]) {
          yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at, owner_id)
                     VALUES (${id}, 't', 'b', '2026-01-01', '2026-01-01', ${owner})`;
          yield* sql`INSERT INTO shares (note_id, token, created_at) VALUES (${id}, ${`secret-${id}`}, '2026-01-01')`;
        }
        yield* migrate;
        return yield* sql`SELECT note_id, token, options FROM shares ORDER BY note_id`;
      }),
    );
    expect(shares).toEqual([
      { note_id: "mine", token: "secret-mine", options: "{}" },
      { note_id: "theirs", token: "secret-theirs", options: "{}" },
    ]);
  });

  test("0027 leaves every account there is without first steps, and its notes alone", async () => {
    const [onboarding, notes] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0027");
        yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   SELECT 'other', 'other', 'Other', 'x', id, '2026-01-01' FROM roles LIMIT 1`;
        for (const owner of ["owner", "other"])
          yield* sql`INSERT INTO notes (id, title, body, created_at, updated_at, owner_id)
                     VALUES (${owner}, 't', 'b', '2026-01-01', '2026-01-01', ${owner})`;
        yield* migrate;
        return [
          yield* sql`SELECT * FROM onboarding`,
          yield* sql`SELECT id, owner_id FROM notes ORDER BY id`,
        ] as const;
      }),
    );
    expect(onboarding).toEqual([]);
    expect(notes).toEqual([
      { id: "other", owner_id: "other" },
      { id: "owner", owner_id: "owner" },
    ]);
  });

  test("0028 lets admins alone make reset links, and erasing either account takes its links", async () => {
    const [scopes, left] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* sql`PRAGMA foreign_keys = ON`;
        yield* before("0028");
        for (const id of ["a", "b", "c"])
          yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                     VALUES (${id}, ${id}, ${id}, 'x', 'member', '2026-01-01')`;
        yield* migrate;
        for (const [user, by] of [
          ["a", "b"],
          ["b", "c"],
          ["owner", null],
        ])
          yield* sql`INSERT INTO password_resets (user_id, token_hash, created_by, created_at, expires_at)
                     VALUES (${user}, ${user}, ${by}, '2026-01-01', '2026-01-01')`;
        // As code from before this table erases an account, knowing nothing of it.
        yield* sql`DELETE FROM users WHERE id = 'b'`;
        return [
          yield* sql`SELECT id, instr(scopes, 'users:reset:all') > 0 AS holds FROM roles ORDER BY id`,
          yield* sql`SELECT user_id FROM password_resets`,
        ] as const;
      }),
    );
    expect(scopes).toEqual([
      { id: "admin", holds: 1 },
      { id: "member", holds: 0 },
    ]);
    expect(left).toEqual([{ user_id: "owner" }]);
  });

  test("0029 lets every account attach files, and erasing one takes only its own", async () => {
    const [scopes, left] = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* sql`PRAGMA foreign_keys = ON`;
        yield* before("0029");
        yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   VALUES ('a', 'a', 'a', 'x', 'member', '2026-01-01')`;
        yield* migrate;
        for (const owner of ["a", "owner"])
          yield* sql`INSERT INTO files (owner_id, id, name, type, bytes, sha256, created_at)
                     VALUES (${owner}, 'same-id', 'n.txt', 'text/plain', 1, 'x', '2026-01-01')`;
        // As code from before this table erases an account, knowing nothing of it.
        yield* sql`DELETE FROM users WHERE id = 'a'`;
        return [
          yield* sql`SELECT id, instr(scopes, 'files:read:self') > 0 AS reads,
                       instr(scopes, 'files:write:self') > 0 AS writes FROM roles ORDER BY id`,
          yield* sql`SELECT owner_id FROM files`,
        ] as const;
      }),
    );
    expect(scopes).toEqual([
      { id: "admin", reads: 1, writes: 1 },
      { id: "member", reads: 1, writes: 1 },
    ]);
    expect(left).toEqual([{ owner_id: "owner" }]);
  });

  test("0030 leaves every account's files as they are, counted as used until seen otherwise", async () => {
    const files = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0030");
        yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   VALUES ('a', 'a', 'a', 'x', 'member', '2026-01-01')`;
        for (const owner of ["a", "owner"])
          yield* sql`INSERT INTO files (owner_id, id, name, type, bytes, sha256, created_at, stored_at)
                     VALUES (${owner}, 'same-id', 'n.txt', 'text/plain', 1, 'x', '2026-01-01', '2026-01-01')`;
        yield* migrate;
        return yield* sql`SELECT owner_id, stored_at, unused_at, removed_at FROM files ORDER BY owner_id`;
      }),
    );
    const untouched = { stored_at: "2026-01-01", unused_at: null, removed_at: null };
    expect(files).toEqual([
      { owner_id: "a", ...untouched },
      { owner_id: "owner", ...untouched },
    ]);
  });

  test("every account's tokens and apps from before limits still reach all of it", async () => {
    const rows = await onFreshDb((sql) =>
      Effect.gen(function* () {
        yield* before("0032");
        yield* sql`INSERT INTO users (id, username, name, password_hash, role_id, created_at)
                   VALUES ('a', 'a', 'a', 'x', 'member', '2026-01-01')`;
        yield* sql`INSERT INTO oauth_clients (id, name, redirect_uris, auth_method, created_at)
                   VALUES ('c', 'App', '[]', 'none', '2026-01-01')`;
        for (const owner of ["a", "owner"]) {
          yield* sql`INSERT INTO personal_tokens (id, owner_id, name, token_hash, scopes, allowed_clients, created_at)
                     VALUES (${`t-${owner}`}, ${owner}, 'T', ${`h-${owner}`}, '["notes:read:self"]', '[]', '2026-01-01')`;
          yield* sql`INSERT INTO oauth_grants (id, client_id, owner_id, scopes, as_human, created_at, last_used_at)
                     VALUES (${`g-${owner}`}, 'c', ${owner}, '["notes:read:self"]', 1, '2026-01-01', '2026-01-01')`;
        }
        yield* migrate;
        return yield* sql`SELECT id, token_hash AS hash, scopes, "limit" FROM personal_tokens
          UNION ALL SELECT id, '', scopes, "limit" FROM oauth_grants ORDER BY id`;
      }),
    );
    const kept = { scopes: '["notes:read:self"]', limit: null };
    expect(rows).toEqual([
      { id: "g-a", hash: "", ...kept },
      { id: "g-owner", hash: "", ...kept },
      { id: "t-a", hash: "h-a", ...kept },
      { id: "t-owner", hash: "h-owner", ...kept },
    ]);
  });

  test("a failing migration rolls back the whole batch", async () => {
    const broken = [
      ...MIGRATIONS,
      { id: "9999.broken", statements: ["CREATE TABLE nope (", "SELECT 1"] },
    ];
    const [exit, notes] = await onFreshDb((sql) =>
      Effect.all([
        Effect.exit(migrateWith(broken)),
        sql`SELECT name FROM sqlite_master WHERE name = 'notes'`,
      ]),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    expect(notes).toEqual([]);
  });

  test("the store's database is migrated before it is handed out", async () => {
    const recorded = await Effect.runPromise(
      Effect.flatMap(SqlClient.SqlClient, applied).pipe(Effect.provide(sqlite(":memory:"))),
    );
    expect(recorded).toEqual(ids);
  });
});
