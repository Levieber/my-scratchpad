import { type ErrorCode, ERROR_MESSAGES } from "@/shared/domain/errors";
import { USER_RULES } from "@/shared/domain/rules";
import type { Lang } from "@/shared/i18n/lang";

import { activity } from "./activity";
import { web } from "./web";

export const en = {
  lang: "en" as Lang,
  // The API's own messages: the server speaks English, so English has one wording.
  errors: ERROR_MESSAGES as Readonly<Record<ErrorCode, string>>,
  rules: USER_RULES,
  activity,
  web,
};

export type Dictionary = typeof en;
