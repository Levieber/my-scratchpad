// The database file: opened, with the pragmas the schema relies on, and migrated.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import * as SqliteClient from "@effect/sql-sqlite-bun/SqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { migrate } from "./migrations";

/** A migrated SQLite database, with the pragmas the schema relies on. */
export const sqlite = (filename: string) =>
  Layer.effectDiscard(Effect.orDie(migrate)).pipe(
    Layer.provideMerge(
      Layer.unwrap(
        Effect.sync(() => {
          if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
          // Revisions are deleted with their note through ON DELETE CASCADE.
          return SqliteClient.layer({ filename, foreignKeys: true });
        }),
      ),
    ),
  );
