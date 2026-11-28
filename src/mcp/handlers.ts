// What each tool does: a call to the HTTP API, through the same Client the CLI uses.
import * as Effect from "effect/Effect";

import { Client } from "@/client/client";
import type { Note } from "@/shared/domain";

import { Notes } from "./tools";

// Keep list output compact; full bodies only via scratchpad_get.
const summary = (n: Note) => ({
  id: n.id,
  title: n.title,
  tags: n.tags,
  kind: n.kind,
  ...(n.progress.total > 0 && { progress: n.progress }),
  ...(n.parent_id && { parent_id: n.parent_id }),
  ...(n.subpages > 0 && { subpages: n.subpages }),
  author: n.author,
  updated_at: n.updated_at,
  preview: n.body.length > 200 ? n.body.slice(0, 200) + "…" : n.body,
});

/** The note tools, the same over stdio and over HTTP (claude.ai's connectors). */
export const Handlers = Notes.toLayer(
  Effect.map(Client, (client) =>
    Notes.of({
      scratchpad_search: ({ query, tags, kind, author, parent, limit }) =>
        Effect.map(
          client.list({ q: query, tag: tags, kind, author, parent, limit: limit ?? 20 }),
          (notes) => notes.map(summary),
        ),
      scratchpad_get: ({ id }) => client.get(id),
      scratchpad_create: (input) => client.create(input),
      scratchpad_append: ({ id, text }) => client.append(id, text),
      scratchpad_update: ({ id, ...patch }) => client.update(id, patch),
      scratchpad_history: ({ id, limit }) => client.revisions(id, { limit: limit ?? 20 }),
      scratchpad_diff: ({ id, ...q }) => client.diff(id, q),
      scratchpad_delete: ({ id }) => Effect.as(client.delete(id), { deleted: id }),
      scratchpad_views: () => client.views(),
      scratchpad_save_view: (view) => client.createView(view),
      scratchpad_share: ({ id, embeds, links }) => client.share(id, { embeds, links }),
      scratchpad_unshare: ({ id }) => Effect.as(client.unshare(id), { unshared: id }),
      scratchpad_shares: () => client.shares(),
    }),
  ),
);
