// The first steps of a new account: the starter notes it begins with, as every client reads them.

export const STARTER_NAMES = ["space", "welcome", "links", "tags", "board"] as const;
export type StarterName = (typeof STARTER_NAMES)[number];

/** A starter note before it is anyone's; `under` is the starter note it is kept under. */
export type StarterText = {
  name: StarterName;
  title: string;
  tags: string[];
  body: string;
  under?: StarterName;
};

/** `POST /api/onboarding/starter`'s answer: each starter note, and whether it was made just now. */
export type StarterNote = { name: StarterName; id: string; title: string; created: boolean };
export type StarterResult = { notes: StarterNote[] };
