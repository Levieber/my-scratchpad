import { BUILD, commitUrl, shortCommit } from "@/shared/domain/build";
import { QuietLink } from "@/shared/ui/components/content/quiet";
import { t } from "@/shared/ui/helpers/lang";

/** The commit this app was built from, linking to it when it can. */
export function AppVersion() {
  const short = shortCommit(BUILD.commit);
  const url = commitUrl(BUILD);
  return url ? (
    <QuietLink
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={t.settings.version(short)}
      className="min-w-0"
    >
      {short}
    </QuietLink>
  ) : (
    <span className="min-w-0 truncate">{short}</span>
  );
}
