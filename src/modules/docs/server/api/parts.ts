// What many operations of the API's description share.
import { DOCS_LANGS } from "@/modules/docs/domain/docs";

export const json = (schema: object) => ({ content: { "application/json": { schema } } });

export const error = (description: string) => ({
  description,
  ...json({ $ref: "#/components/schemas/Error" }),
});

export const unsupportedMediaType = (accepted: readonly string[], patch = false) => ({
  description: `Unsupported Content-Type (unsupportedMediaType); send ${accepted.join(", ")}`,
  ...(patch && {
    headers: {
      "Accept-Patch": {
        description: "Media types accepted by PATCH on this resource (RFC 5789)",
        schema: { type: "string", example: accepted.join(", ") },
      },
    },
  }),
  ...json({ $ref: "#/components/schemas/Error" }),
});

export const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };

export const linkHeader = {
  name: "X-Pad-Link",
  in: "header",
  required: true,
  schema: { type: "string" },
  description: "The link's secret: a header, since a host may log addresses",
};

export const linkTokenParam = {
  name: "token",
  in: "path",
  required: true,
  schema: { type: "string" },
};

export const docsLangParam = {
  name: "lang",
  in: "query",
  schema: { type: "string", enum: DOCS_LANGS, default: "en" },
};

export const starterLangParam = {
  ...docsLangParam,
  description: "The language the starter notes are written in",
};
