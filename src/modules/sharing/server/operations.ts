// The operations on share links: what each takes, answers and refuses.
import { described, operation } from "@/modules/docs/server/api/operation";
import { idParam } from "@/modules/docs/server/api/parts";

const unshareAlong = operation({
  id: "unshareAlong",
  summary: "Revoke the links that the note's link brought in, and keep its own",
  description:
    "Ends each link whose `via` is this note, and those they brought in. A note that had a link before this one was shared with it stays shared; one that got its link this way loses it, even when that link was asked for again since. To share them again, `POST /api/notes/{id}/share` with `embeds` or `links`: they get new links.",
  parameters: [idParam],
  gives: { status: 204, what: "Revoked (or it had brought in none)" },
  refuses: { 404: "No note has this id (noteNotFound)" },
});

export const sharePaths = {
  "/api/notes/{id}/share/along": described({ delete: unshareAlong }),
};
