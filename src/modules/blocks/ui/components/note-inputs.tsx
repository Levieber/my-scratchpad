import { createContext, useContext } from "react";

import type { PadInputData } from "@/modules/blocks/domain/components";

/**
 * The values typed into the note being read (its `pad-input` blocks), and how to change one: by
 * rewriting the note's body (blocks/domain/block-inputs.ts), so the edit is an ordinary save with its
 * history. `set` is null where the note can't be edited, and answers false for a name no block
 * of the body declares. `host` is the note's id, which a block's `history("this", …)` names.
 */
export type NoteInputs = {
  inputs: readonly PadInputData[];
  host?: string | undefined;
  set: ((name: string, value: string) => boolean) | null;
};

const NONE: NoteInputs = { inputs: [], set: null };

export const NoteInputsContext = createContext<NoteInputs>(NONE);

export const useNoteInputs = () => useContext(NoteInputsContext);
