import { useEffect } from "react";

/**
 * Ends what index.html shows until the app's code has run (the turning logo): once the first
 * render is on screen, it fades out and goes, so the app appears from under it rather than
 * replacing it. With reduced motion it goes at once.
 */
export function BootEnd() {
  useEffect(() => {
    const boot = document.getElementById("boot");
    if (!boot) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      boot.remove();
      return;
    }
    boot.addEventListener("transitionend", () => boot.remove(), { once: true });
    boot.classList.add("done");
    // Where no transition runs (a hidden tab), it still goes.
    setTimeout(() => boot.remove(), 1000);
  }, []);
  return null;
}
