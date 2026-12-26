// What a limited credential reaches: a permission says what kind of data it uses, a limit says
// which notes.
import { normTags } from "@/modules/properties/domain/tags";
import { type Ruled, ruled } from "@/shared/domain/rules";

import type { Scope } from "./scopes";

/** The tag a limit names, as notes have it: a leading `#` is the tag's mark. Null for none. */
export const limitTag = (text: string) => normTags([text.trim().replace(/^#/, "")])[0] ?? null;

/** The only scopes a limited credential holds, whatever it was made with: it reads. */
export const LIMITED_SCOPES: readonly Scope[] = ["notes:read:self", "files:read:self"];

/** Why a limited credential can't be made with these scopes: one it could never use is a mistake. */
export const limitRefusal = (scopes: readonly Scope[]): Ruled | undefined => {
  const other = scopes.find((scope) => !LIMITED_SCOPES.includes(scope));
  return other && ruled("limitedScope", other);
};
