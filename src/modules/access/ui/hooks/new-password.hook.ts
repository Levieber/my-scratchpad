import { useRef, useState } from "react";

import { isValidPassword } from "@/modules/access/domain/users";

/**
 * A new password, typed twice since a slip would lock its person out of the next sign-in. What
 * `NewPasswordFields` shows, and `accepted`, which points at the field that is wrong, if one is.
 */
export function useNewPassword() {
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [checked, setChecked] = useState(false);
  const nextField = useRef<HTMLInputElement>(null);
  const againField = useRef<HTMLInputElement>(null);
  const badLength = !isValidPassword(next);
  const differs = next !== again;

  const accepted = () => {
    if (!badLength && !differs) return true;
    setChecked(true);
    (badLength ? nextField : againField).current?.focus();
    return false;
  };

  const clear = () => {
    setNext("");
    setAgain("");
    setChecked(false);
  };

  return {
    password: next,
    accepted,
    clear,
    fields: {
      next: { ref: nextField, value: next, onValueChange: setNext },
      again: { ref: againField, value: again, onValueChange: setAgain },
      badLength: checked && badLength,
      differs: checked && !badLength && differs,
    },
  };
}
