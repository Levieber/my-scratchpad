// The tag a person types to limit what an app or a token reads.
import { LIMITED_SCOPES } from "@/modules/access/domain/limit";
import type { Scope } from "@/modules/access/domain/scopes";

/** Null for none; a leading `#` is the tag's mark, not part of it. */
export const typedTag = (text: string) =>
  text.trim().replace(/^#/, "").trim().toLowerCase() || null;

/** Whether what holds these can be limited to a tag: only what just reads can. */
export const canBeLimited = (scopes: readonly Scope[]) =>
  scopes.every((scope) => LIMITED_SCOPES.includes(scope));
