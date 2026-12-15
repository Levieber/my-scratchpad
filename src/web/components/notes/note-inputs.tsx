import { createContext, useContext } from "react";

import type { PadInputData } from "@/shared/components";

/**
 * The values typed into the note being read (its `pad-input` blocks), and how to change one: by
 * rewriting the note's body (shared/block-inputs.ts), so the edit is an ordinary save with its
 * history. `set` is null where the note can't be edited, and answers false for a name no block
 * of the body declares.
 */
export type NoteInputs = {
  inputs: readonly PadInputData[];
  set: ((name: string, value: string) => boolean) | null;
};

const NONE: NoteInputs = { inputs: [], set: null };

export const NoteInputsContext = createContext<NoteInputs>(NONE);

export const useNoteInputs = () => useContext(NoteInputsContext);
