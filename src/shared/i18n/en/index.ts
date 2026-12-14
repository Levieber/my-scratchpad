import { type ErrorCode, ERROR_MESSAGES } from "@/shared/errors";

import { activity } from "./activity";

export const en = {
  lang: "en" as "en" | "pt-BR",
  // The API's own messages: the server speaks English, so English has one wording.
  errors: ERROR_MESSAGES as Readonly<Record<ErrorCode, string>>,
  activity,
};

export type Dictionary = typeof en;
