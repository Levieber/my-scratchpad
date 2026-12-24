// What the view endpoints read: a view's name and query, and how it is shown.
import * as Effect from "effect/Effect";

import { type Request, readJson, readOptionalObject, refuse, together } from "@/app/server/http";
import { isLayout, isObject, LAYOUT_KEYS } from "@/modules/views/domain/layouts";
import type { NewView, ViewPatch } from "@/shared/domain/domain";
import { ruled } from "@/shared/domain/rules";

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** A view's name as kept: trimmed, and cut to the 64 characters a name may have. */
const viewName = (name: string) => name.trim().slice(0, 64);

const check = (ok: boolean, ...refused: Parameters<typeof refuse>) =>
  ok ? Effect.void : Effect.fail(refuse(...refused));

/**
 * A view's fields from a request body: all of them to create one (`POST`, name and query
 * required), only those it changes to edit one (`PATCH`). A layout this server doesn't know is
 * refused, so a client finds out now rather than when the view comes back as the list.
 */
export const readView = <Create extends boolean>(req: Request, { create }: { create: Create }) =>
  Effect.gen(function* () {
    const body = yield* readJson(
      req,
      create ? ["application/json"] : ["application/merge-patch+json", "application/json"],
    );
    if (!isObject(body)) return yield* refuse("invalidBody", 400, ruled("viewObject"));
    const { name, query, layout, options } = body;
    const text = (field: string, value: unknown) =>
      check(
        nonEmpty(value) || (!create && value === undefined),
        "invalidBody",
        400,
        ruled("emptyText", field),
      );
    yield* together({
      name: text("name", name),
      query: text("query", query),
      layout: check(
        layout === undefined || layout === null || isLayout(layout),
        "invalidLayout",
        400,
        ruled("viewLayout", LAYOUT_KEYS.join(", ")),
      ),
      options: check(
        options === undefined || isObject(options),
        "invalidViewOptions",
        400,
        ruled("options"),
      ),
    });
    const view: ViewPatch = {
      ...(nonEmpty(name) && { name: viewName(name) }),
      ...(nonEmpty(query) && { query: query.trim() }),
      ...((layout === null || isLayout(layout)) && { layout }),
      ...(isObject(options) && { options }),
    };
    return view as Create extends true ? NewView : ViewPatch;
  });

/** `POST /api/views/:id/copy`: nothing, or `{ name }` for the copy's name. */
export const readCopy = (req: Request) =>
  Effect.gen(function* () {
    const { name } = yield* readOptionalObject(req);
    if (name === undefined) return {};
    if (!nonEmpty(name)) return yield* refuse("invalidBody", 400, ruled("emptyText", "name"));
    return { name: viewName(name) };
  });
