import { useEffect, useState } from "react";

/**
 * `text` for a live region, filled a frame after the region is there: one that arrives already
 * filled is often not read out.
 */
export function useSaid(text: string) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSaid(text));
    return () => cancelAnimationFrame(frame);
  }, [text]);
  return text && said;
}
