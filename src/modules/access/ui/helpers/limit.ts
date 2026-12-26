import { LIMITED_SCOPES } from "@/modules/access/domain/limit";
import type { Scope } from "@/modules/access/domain/scopes";

/** Whether what holds these can be limited to a tag: only what just reads can. */
export const canBeLimited = (scopes: readonly Scope[]) =>
  scopes.every((scope) => LIMITED_SCOPES.includes(scope));
