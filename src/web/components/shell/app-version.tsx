import { BUILD, commitUrl, shortCommit } from "@/shared/build";
import { QuietLink } from "@/web/components/shell/quiet";

/** The commit this app was built from, linking to it when it can. */
export function AppVersion() {
  const short = shortCommit(BUILD.commit);
  const url = commitUrl(BUILD);
  return url ? (
    <QuietLink
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Version ${short}`}
      className="min-w-0"
    >
      {short}
    </QuietLink>
  ) : (
    <span className="min-w-0 truncate">{short}</span>
  );
}
