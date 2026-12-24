import { originWords } from "@/modules/access/domain/author";
import type { Attribution } from "@/modules/access/domain/oauth";
import { t } from "@/shared/ui/helpers/lang";

/** Where an app's changes say they come from: `mcp or pad · claude-code`; empty when nowhere. */
export const appOrigin = (app: Pick<Attribution, "allowed_clients" | "caller">) =>
  originWords({ client: app.allowed_clients.join(t.query.or) || null, caller: app.caller });
