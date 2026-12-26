// What a limited credential reaches: a permission says what kind of data it uses, a limit says
// which notes.
import { type Ruled, ruled } from "@/shared/domain/rules";

import type { Scope } from "./scopes";

/** The only scopes a limited credential holds, whatever it was made with: it reads. */
export const LIMITED_SCOPES: readonly Scope[] = ["notes:read:self", "files:read:self"];

/** Why a limited credential can't be made with these scopes: one it could never use is a mistake. */
export const limitRefusal = (scopes: readonly Scope[]): Ruled | undefined => {
  const other = scopes.find((scope) => !LIMITED_SCOPES.includes(scope));
  return other && ruled("limitedScope", other);
};
