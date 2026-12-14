import { type ErrorCode, ERROR_MESSAGES } from "@/shared/errors";
import type { Lang } from "@/shared/i18n/text";

import { activity } from "./activity";
import { cli } from "./cli";

export const en = {
  lang: "en" as Lang,
  // The API's own messages: the server speaks English, so English has one wording.
  errors: ERROR_MESSAGES as Readonly<Record<ErrorCode, string>>,
  activity,
  cli,
};

export type Dictionary = typeof en;
