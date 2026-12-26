import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * One schema change, identified by a permanent name and recorded in `schema_migrations` once
 * applied. Append new ones to the end of the list; never edit or reorder one that has shipped.
 */
export type Migration = { id: string; statements: string[] };

export const MIGRATIONS: Migration[] = [
  {
    // `IF NOT EXISTS` on the first two only: databases created before this bookkeeping already
    // have these tables, and must adopt them rather than fail. Nothing after this needs it.
    id: "0001.notes",
    statements: [
      `CREATE TABLE IF NOT EXISTS notes (
         id TEXT PRIMARY KEY,
         title TEXT NOT NULL,
         body TEXT NOT NULL DEFAULT '',
         tags TEXT NOT NULL DEFAULT '[]',
         pinned INTEGER NOT NULL DEFAULT 0,
         author TEXT NOT NULL DEFAULT 'human',
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
    ],
  },
  {
    id: "0002.notes_fts",
    statements: [
      `CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
         title, body, tags, content='notes', content_rowid='rowid'
       )`,
      `CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
         INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
       END`,
      `CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
         INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
       END`,
      `CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
         INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
         INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
       END`,
    ],
  },
  {
    // Matches the list order: pinned first, then most recently updated.
    id: "0003.notes_order_index",
    statements: ["CREATE INDEX notes_order ON notes(pinned DESC, updated_at DESC)"],
  },
  {
    // Notes were already classified by hand with tags; those tags stay, the kind is read from them.
    id: "0004.notes_kind",
    statements: [
      "ALTER TABLE notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'note'",
      `UPDATE notes SET kind = 'reference' WHERE EXISTS (
         SELECT 1 FROM json_each(notes.tags) WHERE value IN ('checklist', 'principles')
       )`,
    ],
  },
  {
    // Each existing note starts its history with its current state, so the first edit after this
    // has something to be diffed against. Its lines count as added, like a newly created note's.
    id: "0005.note_revisions",
    statements: [
      `CREATE TABLE note_revisions (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
         title TEXT NOT NULL,
         body TEXT NOT NULL,
         tags TEXT NOT NULL,
         kind TEXT NOT NULL,
         author TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         added INTEGER NOT NULL DEFAULT 0,
         removed INTEGER NOT NULL DEFAULT 0
       )`,
      "CREATE INDEX note_revisions_note ON note_revisions(note_id, id)",
      `INSERT INTO note_revisions (note_id, title, body, tags, kind, author, updated_at, added)
       SELECT id, title, body, tags, kind, author, updated_at,
              CASE WHEN body = '' THEN 0 ELSE length(body) - length(replace(body, char(10), '')) + 1 END
       FROM notes ORDER BY created_at`,
    ],
  },
  {
    // A saved search. The name is unique ignoring case, so two views can't differ only by it.
    id: "0006.views",
    statements: [
      `CREATE TABLE views (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL COLLATE NOCASE UNIQUE,
         query TEXT NOT NULL,
         created_at TEXT NOT NULL
       )`,
    ],
  },
  {
    // Pinning was never used. The column goes, and the list order keeps only its recency half.
    // The index has to go first: SQLite refuses to drop a column an index still uses.
    id: "0007.drop_pinned",
    statements: [
      "DROP INDEX notes_order",
      "ALTER TABLE notes DROP COLUMN pinned",
      "CREATE INDEX notes_order ON notes(updated_at DESC)",
    ],
  },
  {
    // Pinning is back as a short list for the home page rather than a flag on every note: its
    // own table keeps it out of the note's content, its version and its history.
    id: "0008.pins",
    statements: [
      `CREATE TABLE pins (
         note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
         pinned_at TEXT NOT NULL
       )`,
    ],
  },
  {
    // Which notes an agent hook shows, per hook and per scope (shared/hooks.ts). Hand-picked ids
    // are a JSON list rather than rows: a deleted note is skipped when read and dropped on the
    // next write, so deleting a note needs no hook bookkeeping.
    id: "0009.hook_selections",
    statements: [
      `CREATE TABLE hook_selections (
         hook TEXT NOT NULL,
         scope TEXT NOT NULL,
         query TEXT,
         include TEXT NOT NULL DEFAULT '[]',
         note_limit INTEGER NOT NULL,
         updated_at TEXT NOT NULL,
         updated_by TEXT NOT NULL,
         PRIMARY KEY (hook, scope)
       )`,
    ],
  },
  {
    // How a view shows its notes (shared/layouts.ts). No layout means the device's preference,
    // which is what views saved before this get. Options are a JSON object, kept as written.
    id: "0010.view_layouts",
    statements: [
      "ALTER TABLE views ADD COLUMN layout TEXT",
      "ALTER TABLE views ADD COLUMN options TEXT NOT NULL DEFAULT '{}'",
    ],
  },
  {
    // Pages under pages. Deleting a page leaves what was under it at the top rather than deleting
    // it: a note is never lost to a delete it wasn't the target of.
    id: "0011.note_parents",
    statements: [
      "ALTER TABLE notes ADD COLUMN parent_id TEXT REFERENCES notes(id) ON DELETE SET NULL",
      "CREATE INDEX notes_parent ON notes(parent_id)",
    ],
  },
  {
    // The agent hooks are gone, and with them the choice of which notes they show. Archives that
    // still carry `hook_selections` import with that part ignored (shared/archive.ts).
    id: "0012.drop_hook_selections",
    statements: ["DROP TABLE hook_selections"],
  },
  {
    // Read-only links to a note, one per note. `via` is the share that brought this one in (the
    // note's embedded views showed it): revoking that one revokes these with it, and deleting a
    // note revokes its link. Never in an export: a link is a secret, and an archive a backup.
    id: "0013.shares",
    statements: [
      `CREATE TABLE shares (
         note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
         token TEXT NOT NULL UNIQUE,
         created_at TEXT NOT NULL,
         via TEXT REFERENCES shares(note_id) ON DELETE CASCADE
       )`,
      "CREATE INDEX shares_via ON shares(via)",
    ],
  },
  {
    // The trash: deleting a note or a view stamps it, and only a permanent delete (or 30 days)
    // removes the row. Null is alive, which every row already is.
    id: "0014.trash",
    statements: [
      "ALTER TABLE notes ADD COLUMN deleted_at TEXT",
      "ALTER TABLE views ADD COLUMN deleted_at TEXT",
      "CREATE INDEX notes_deleted ON notes(deleted_at) WHERE deleted_at IS NOT NULL",
    ],
  },
  {
    // Every write to the scratchpad, kept forever (no cascade on target) so changes can be
    // reviewed and undone. Nothing is backfilled: the log starts when this ships.
    id: "0015.activity",
    statements: [
      `CREATE TABLE activity (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         created_at TEXT NOT NULL,
         author TEXT NOT NULL,
         action TEXT NOT NULL,
         target TEXT NOT NULL,
         detail TEXT,
         reviewed_at TEXT
       )`,
      "CREATE INDEX activity_order ON activity(created_at DESC, id DESC)",
      "CREATE INDEX activity_target ON activity(target, created_at DESC, id DESC)",
      "CREATE INDEX activity_reviewed ON activity(reviewed_at) WHERE reviewed_at IS NULL",
    ],
  },
  {
    // Kinds are retired: a reference is a note tagged `reference`. The tag is only added,
    // after the others, and nothing else moves (not updated_at: no one edited the note). The kind
    // column stays, kept in step with the tag on every write, so the code before this still reads
    // the right kind; revisions keep theirs, and reading one adds the tag (shared/reference.ts).
    id: "0016.reference_tags",
    statements: [
      `UPDATE notes SET tags = json_insert(tags, '$[#]', 'reference')
       WHERE kind = 'reference'
         AND NOT EXISTS (SELECT 1 FROM json_each(notes.tags) WHERE value = 'reference')`,
    ],
  },
  {
    // Signed-in browsers. Credentials, not the person's data: no export carries them.
    id: "0017.sessions",
    statements: [
      `CREATE TABLE sessions (
         id TEXT PRIMARY KEY,
         token_hash TEXT NOT NULL UNIQUE,
         user_agent TEXT NOT NULL,
         created_at TEXT NOT NULL,
         last_used_at TEXT NOT NULL
       )`,
    ],
  },
  {
    // Apps signed in with OAuth. Credentials, not the person's data: no export carries them, and
    // every secret (code, access token, refresh token, client secret) is stored as a hash.
    id: "0018.oauth",
    statements: [
      `CREATE TABLE oauth_clients (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL,
         redirect_uris TEXT NOT NULL,
         auth_method TEXT NOT NULL,
         secret_hash TEXT,
         created_at TEXT NOT NULL
       )`,
      `CREATE TABLE oauth_codes (
         code_hash TEXT PRIMARY KEY,
         client_id TEXT NOT NULL,
         redirect_uri TEXT NOT NULL,
         challenge TEXT NOT NULL,
         scopes TEXT NOT NULL,
         as_human INTEGER NOT NULL,
         expires_at TEXT NOT NULL
       )`,
      `CREATE TABLE oauth_grants (
         id TEXT PRIMARY KEY,
         client_id TEXT NOT NULL,
         scopes TEXT NOT NULL,
         as_human INTEGER NOT NULL,
         created_at TEXT NOT NULL,
         last_used_at TEXT NOT NULL
       )`,
      `CREATE TABLE oauth_tokens (
         token_hash TEXT PRIMARY KEY,
         grant_id TEXT NOT NULL,
         kind TEXT NOT NULL,
         expires_at TEXT NOT NULL,
         used_at TEXT
       )`,
      "CREATE INDEX oauth_tokens_grant ON oauth_tokens(grant_id)",
      "CREATE INDEX oauth_grants_client ON oauth_grants(client_id)",
    ],
  },
  {
    // Where each write came from (shared/author.ts Origin), and what a grant's writes are recorded
    // as. Nothing is backfilled: null is "not recorded", which is true of every row before this. A
    // grant from before keeps `as_human` and its client's name as its author (storage/oauth.ts).
    id: "0019.write_origin",
    statements: [
      ...["notes", "note_revisions", "activity"].flatMap((table) => [
        `ALTER TABLE ${table} ADD COLUMN client TEXT`,
        `ALTER TABLE ${table} ADD COLUMN caller TEXT`,
        `ALTER TABLE ${table} ADD COLUMN model TEXT`,
      ]),
      ...["oauth_codes", "oauth_grants"].flatMap((table) => [
        `ALTER TABLE ${table} ADD COLUMN author TEXT`,
        `ALTER TABLE ${table} ADD COLUMN caller TEXT`,
        `ALTER TABLE ${table} ADD COLUMN allowed_clients TEXT`,
      ]),
    ],
  },
  {
    // Discord-style roles (named scope bundles with rankable `position`) and users who own data.
    // Identity (`users.id`) is separate from privilege (`users.role_id`). Each `owner_id` defaults
    // to the seeded initial owner row so old code still writes safely on revert. `views` is rebuilt
    // because SQLite cannot drop a table-wide UNIQUE(name) constraint in place.
    id: "0020.users",
    statements: [
      `CREATE TABLE roles (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL UNIQUE COLLATE NOCASE,
         position INTEGER NOT NULL,
         scopes TEXT NOT NULL DEFAULT '[]',
         created_at TEXT NOT NULL
       )`,
      `INSERT INTO roles (id, name, position, scopes, created_at) VALUES
         ('admin', 'Admin', 100, '["notes:read:self","notes:write:self","notes:delete:self","trash:read:self","trash:restore:self","trash:purge:self","views:read:self","views:write:self","shares:read:self","shares:write:self","activity:read:self","activity:review:self","activity:revert:self","recurring:run:self","export:read:self","import:write:self","sessions:manage:self","grants:manage:self","oauth:approve:self","backups:read:all"]', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
         ('member', 'Member', 10, '["notes:read:self","notes:write:self","notes:delete:self","trash:read:self","trash:restore:self","trash:purge:self","views:read:self","views:write:self","shares:read:self","shares:write:self","activity:read:self","activity:review:self","activity:revert:self","recurring:run:self","export:read:self","import:write:self","sessions:manage:self","grants:manage:self","oauth:approve:self"]', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      `CREATE TABLE users (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL,
         role_id TEXT NOT NULL REFERENCES roles(id),
         version INTEGER NOT NULL DEFAULT 0,
         created_at TEXT NOT NULL
       )`,
      `INSERT INTO users (id, name, role_id, created_at)
       VALUES ('owner', 'Owner', 'admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      ...["notes", "activity", "sessions", "oauth_codes", "oauth_grants"].map(
        (table) => `ALTER TABLE ${table} ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner'`,
      ),
      "CREATE INDEX notes_owner ON notes(owner_id, updated_at DESC)",
      "CREATE INDEX activity_owner ON activity(owner_id, created_at DESC, id DESC)",
      "CREATE INDEX activity_owner_target ON activity(owner_id, target, created_at DESC, id DESC)",
      `CREATE TABLE views_by_owner (
         id TEXT PRIMARY KEY,
         name TEXT NOT NULL COLLATE NOCASE,
         query TEXT NOT NULL,
         created_at TEXT NOT NULL,
         layout TEXT,
         options TEXT NOT NULL DEFAULT '{}',
         deleted_at TEXT,
         owner_id TEXT NOT NULL DEFAULT 'owner' REFERENCES users(id),
         UNIQUE (owner_id, name)
       )`,
      `INSERT INTO views_by_owner (id, name, query, created_at, layout, options, deleted_at)
       SELECT id, name, query, created_at, layout, options, deleted_at FROM views`,
      "DROP TABLE views",
      "ALTER TABLE views_by_owner RENAME TO views",
    ],
  },
  {
    id: "0021.auth_and_invites",
    statements: [
      "ALTER TABLE users ADD COLUMN username TEXT",
      "ALTER TABLE users ADD COLUMN password_hash TEXT",
      "CREATE UNIQUE INDEX users_username ON users(username COLLATE NOCASE) WHERE username IS NOT NULL",
      `CREATE TABLE invites (
         id TEXT PRIMARY KEY,
         token_hash TEXT NOT NULL UNIQUE,
         role_id TEXT NOT NULL REFERENCES roles(id),
         created_by TEXT NOT NULL REFERENCES users(id),
         expires_at TEXT NOT NULL,
         used_at TEXT,
         used_by TEXT REFERENCES users(id),
         created_at TEXT NOT NULL
       )`,
      "CREATE INDEX invites_created ON invites(created_at DESC, id)",
      `CREATE TABLE rate_limits (
         key TEXT PRIMARY KEY,
         count INTEGER NOT NULL,
         reset_at INTEGER NOT NULL
       )`,
      "CREATE INDEX rate_limits_reset ON rate_limits(reset_at)",
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'users:read:all', '$[#]', 'invites:manage:all')
       WHERE id = 'admin'`,
    ],
  },
  {
    id: "0022.user_removal",
    statements: [
      "ALTER TABLE users ADD COLUMN deleted_at TEXT",
      "CREATE INDEX users_deleted ON users(deleted_at) WHERE deleted_at IS NOT NULL",
      `CREATE TABLE backup_deletions (
         user_id TEXT PRIMARY KEY,
         requested_at TEXT NOT NULL
       )`,
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'users:remove:all')
       WHERE id = 'admin'`,
    ],
  },
  {
    id: "0023.personal_tokens",
    statements: [
      `CREATE TABLE personal_tokens (
         id TEXT PRIMARY KEY,
         owner_id TEXT NOT NULL REFERENCES users(id),
         name TEXT NOT NULL,
         token_hash TEXT NOT NULL UNIQUE,
         scopes TEXT NOT NULL,
         author TEXT,
         caller TEXT,
         allowed_clients TEXT NOT NULL DEFAULT '[]',
         expires_at TEXT,
         created_at TEXT NOT NULL,
         last_used_at TEXT
       )`,
      "CREATE INDEX personal_tokens_owner ON personal_tokens(owner_id, created_at DESC, id)",
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'tokens:manage:self')
       WHERE id IN ('admin', 'member')`,
    ],
  },
  {
    id: "0024.backup_scopes",
    statements: [
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'backups:read:self')
       WHERE id IN ('admin', 'member')`,
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'backups:write:all')
       WHERE id = 'admin'`,
    ],
  },
  {
    id: "0025.user_oauth_redirects",
    statements: [
      `CREATE TABLE user_oauth_redirects (
         id TEXT PRIMARY KEY,
         owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         redirect_uri TEXT NOT NULL,
         created_at TEXT NOT NULL,
         UNIQUE (owner_id, redirect_uri)
       )`,
      "CREATE INDEX user_oauth_redirects_owner ON user_oauth_redirects(owner_id, created_at ASC, id)",
    ],
  },
  {
    // How a link works, as a view keeps its own: a new setting is a key, not a column.
    id: "0026.share_options",
    statements: ["ALTER TABLE shares ADD COLUMN options TEXT NOT NULL DEFAULT '{}'"],
  },
  {
    // An account without a row was made before there were first steps to show, and is shown none.
    id: "0027.onboarding",
    statements: [
      `CREATE TABLE onboarding (
         owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
         notes TEXT NOT NULL DEFAULT '{}',
         steps TEXT NOT NULL DEFAULT '[]',
         dismissed_at TEXT,
         created_at TEXT NOT NULL
       )`,
    ],
  },
  {
    // One link per account, the newest. Both references cascade, so erasing either account never
    // waits on a link.
    id: "0028.password_resets",
    statements: [
      `CREATE TABLE password_resets (
         user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
         token_hash TEXT NOT NULL UNIQUE,
         created_by TEXT REFERENCES users(id) ON DELETE CASCADE,
         created_at TEXT NOT NULL,
         expires_at TEXT NOT NULL,
         used_at TEXT
       )`,
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'users:reset:all')
       WHERE id = 'admin'`,
    ],
  },
  {
    // What a file is; its bytes are in the bucket. An id is unique to its account, so a client can
    // choose one without learning whether anyone else has it. `stored_at` is null until the bytes
    // have arrived, and no read shows the file before.
    id: "0029.files",
    statements: [
      `CREATE TABLE files (
         owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         id TEXT NOT NULL,
         name TEXT NOT NULL,
         type TEXT NOT NULL,
         bytes INTEGER NOT NULL,
         sha256 TEXT NOT NULL,
         created_at TEXT NOT NULL,
         stored_at TEXT,
         PRIMARY KEY (owner_id, id)
       )`,
      `UPDATE roles
       SET scopes = json_insert(scopes, '$[#]', 'files:read:self', '$[#]', 'files:write:self')
       WHERE id IN ('admin', 'member')`,
    ],
  },
  {
    // `unused_at` is when a file was first seen with nothing mentioning it, `removed_at` when it
    // had been so for long enough to be hidden (files/storage/clean-up.ts). An erased account's
    // rows are gone at once, so what is left of it in the bucket is queued by its id. A stray is a
    // file in the bucket that `files` doesn't have; its account may not exist, so nothing is
    // referenced. `leaving` is 1 while its bytes are being deleted.
    id: "0030.file_clean_up",
    statements: [
      "ALTER TABLE files ADD COLUMN unused_at TEXT",
      "ALTER TABLE files ADD COLUMN removed_at TEXT",
      `CREATE TABLE file_deletions (
         user_id TEXT PRIMARY KEY,
         requested_at TEXT NOT NULL
       )`,
      `CREATE TABLE stray_files (
         user_id TEXT NOT NULL,
         id TEXT NOT NULL,
         seen_at TEXT NOT NULL,
         leaving INTEGER NOT NULL DEFAULT 0,
         PRIMARY KEY (user_id, id)
       )`,
    ],
  },
  {
    // A file sent in parts has `part_bytes`, the size of each, until all have arrived; meanwhile
    // `bytes` is what is to be sent. `file_parts` says which parts the bucket has.
    id: "0031.file_parts",
    statements: [
      "ALTER TABLE files ADD COLUMN part_bytes INTEGER",
      `CREATE TABLE file_parts (
         owner_id TEXT NOT NULL,
         file_id TEXT NOT NULL,
         part INTEGER NOT NULL,
         PRIMARY KEY (owner_id, file_id, part),
         FOREIGN KEY (owner_id, file_id) REFERENCES files(owner_id, id) ON DELETE CASCADE
       )`,
    ],
  },
  {
    // JSON, so another kind of limit needs no migration; null reaches the whole account.
    id: "0032.credential_limits",
    statements: [
      'ALTER TABLE personal_tokens ADD COLUMN "limit" TEXT',
      'ALTER TABLE oauth_codes ADD COLUMN "limit" TEXT',
      'ALTER TABLE oauth_grants ADD COLUMN "limit" TEXT',
    ],
  },
];

/**
 * Applies every migration not yet recorded, all in one transaction. Succeeds with the ids it ran.
 * Ours rather than effect/sql's Migrator: databases in use already record `schema_migrations` with
 * these string ids, which that Migrator (numeric ids, its own table) wouldn't recognise.
 */
export const migrateWith = Effect.fnUntraced(function* (migrations: readonly Migration[]) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE IF NOT EXISTS schema_migrations (
               id TEXT PRIMARY KEY,
               applied_at TEXT NOT NULL
             )`;
  const applied = new Set(
    (yield* sql<{ id: string }>`SELECT id FROM schema_migrations`).map((row) => row.id),
  );
  const pending = migrations.filter((m) => !applied.has(m.id));

  yield* Effect.gen(function* () {
    for (const migration of pending) {
      for (const statement of migration.statements) yield* sql.unsafe(statement);
      yield* sql`INSERT INTO schema_migrations ${sql.insert({
        id: migration.id,
        applied_at: new Date().toISOString(),
      })}`;
    }
  }).pipe(sql.withTransaction);

  return pending.map((m) => m.id);
});

export const migrate = migrateWith(MIGRATIONS);
