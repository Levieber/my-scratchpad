// What the store can fail with besides a defect: outcomes a caller handles (the server maps each to
// an error response in routes.ts). SQL failures stay defects.
import * as Data from "effect/Data";
import * as Schema from "effect/Schema";

import type { Ruled } from "@/shared/domain/rules";

export class NoteNotFound extends Schema.TaggedError<NoteNotFound>()("NoteNotFound", {
  id: Schema.String,
}) {}
export class NoteExists extends Schema.TaggedError<NoteExists>()("NoteExists", {
  id: Schema.String,
}) {}
/** The note moved on from the version the caller based its write on. */
export class NoteChanged extends Schema.TaggedError<NoteChanged>()("NoteChanged", {
  id: Schema.String,
}) {}
/** An edit's old text isn't in the note, or is there `count` times without replace_all. */
export class EditRefused extends Schema.TaggedError<EditRefused>()("EditRefused", {
  code: Schema.Literals(["matchNotFound", "ambiguousMatch", "noteTooLarge"]),
  index: Schema.Number,
  count: Schema.optionalKey(Schema.Number),
}) {}
/** What was asked would make a note grow past `MAX_GROWN_LENGTH`. */
export class NoteTooLarge extends Schema.TaggedError<NoteTooLarge>()("NoteTooLarge", {}) {}
/** No activity entry has this id: it was never written. */
export class ActivityNotFound extends Schema.TaggedError<ActivityNotFound>()("ActivityNotFound", {
  id: Schema.Number,
}) {}
export class RevisionNotFound extends Schema.TaggedError<RevisionNotFound>()("RevisionNotFound", {
  id: Schema.Number,
}) {}
/** The database can't be queried; `cause` is the driver's error. */
export class DatabaseUnavailable extends Schema.TaggedError<DatabaseUnavailable>()(
  "DatabaseUnavailable",
  { cause: Schema.Unknown },
) {}
/** No live note tagged `kind:template` has this id or title. */
export class TemplateNotFound extends Schema.TaggedError<TemplateNotFound>()("TemplateNotFound", {
  ref: Schema.String,
}) {}
/** More than one live template has this title, and the reference wasn't an id. */
export class AmbiguousTemplate extends Schema.TaggedError<AmbiguousTemplate>()(
  "AmbiguousTemplate",
  { ref: Schema.String, ids: Schema.Array(Schema.String) },
) {}
/** No live template carries a readable `every:` and `next:`, so it isn't a recurring rule. */
export class RecurringNotFound extends Schema.TaggedError<RecurringNotFound>()(
  "RecurringNotFound",
  { id: Schema.String },
) {}
/** `into:` names no live page, so a note made now would have nowhere to go. */
export class RecurringTargetMissing extends Schema.TaggedError<RecurringTargetMissing>()(
  "RecurringTargetMissing",
  { id: Schema.String, into: Schema.String },
) {}
export class ViewNotFound extends Schema.TaggedError<ViewNotFound>()("ViewNotFound", {
  id: Schema.String,
}) {}
export class ViewExists extends Schema.TaggedError<ViewExists>()("ViewExists", {
  name: Schema.String,
}) {}
/** The name belongs to a view in the trash: it keeps it until restored or deleted for good. */
export class ViewInTrash extends Schema.TaggedError<ViewInTrash>()("ViewInTrash", {
  name: Schema.String,
}) {}
/** A parent that doesn't exist, or would put a note under itself. */
export class InvalidParent extends Data.TaggedError("InvalidParent")<{ said: Ruled }> {}
/** A view's options, as written or as an edit would leave them, that its layouts can't read. */
export class InvalidViewOptions extends Data.TaggedError("InvalidViewOptions")<{ said: Ruled }> {}
/** Pinning one more note would go past MAX_PINS. */
export class PinLimit extends Schema.TaggedError<PinLimit>()("PinLimit", {
  max: Schema.Number,
}) {}
/** No note is shared under this token: revoked, deleted, or never minted. */
export class ShareNotFound extends Schema.TaggedError<ShareNotFound>()("ShareNotFound", {}) {}
/** Its secret has been where hosts log it: only a new one makes the link private. */
export class ShareExposed extends Schema.TaggedError<ShareExposed>()("ShareExposed", {}) {}

/** No file of the account has this id, or its bytes never arrived. */
export class FileNotFound extends Schema.TaggedError<FileNotFound>()("FileNotFound", {
  id: Schema.String,
}) {}
/** Nothing is being sent in parts under this id: it never was, has ended or was given up. */
export class UploadNotFound extends Schema.TaggedError<UploadNotFound>()("UploadNotFound", {
  id: Schema.String,
}) {}
/** The id is taken by a file with other bytes. */
export class FileExists extends Schema.TaggedError<FileExists>()("FileExists", {
  id: Schema.String,
}) {}
/** A note shows it, so deleting it would leave a hole there. */
export class FileInUse extends Schema.TaggedError<FileInUse>()("FileInUse", {
  id: Schema.String,
}) {}
/** The bytes under this id are being deleted: it is free again in a moment. */
export class FileLeaving extends Schema.TaggedError<FileLeaving>()("FileLeaving", {
  id: Schema.String,
}) {}
/** The file would take the account past `quota` bytes. */
export class FileQuotaReached extends Schema.TaggedError<FileQuotaReached>()("FileQuotaReached", {
  quota: Schema.Number,
}) {}

export class SessionNotFound extends Schema.TaggedError<SessionNotFound>()("SessionNotFound", {}) {}
export class GrantNotFound extends Schema.TaggedError<GrantNotFound>()("GrantNotFound", {}) {}
export class RedirectNotFound extends Schema.TaggedError<RedirectNotFound>()(
  "RedirectNotFound",
  {},
) {}
export class TokenNotFound extends Schema.TaggedError<TokenNotFound>()("TokenNotFound", {}) {}
export class InviteNotFound extends Schema.TaggedError<InviteNotFound>()("InviteNotFound", {}) {}
export class InviteExpired extends Schema.TaggedError<InviteExpired>()("InviteExpired", {}) {}
export class ResetNotFound extends Schema.TaggedError<ResetNotFound>()("ResetNotFound", {}) {}
export class ResetExpired extends Schema.TaggedError<ResetExpired>()("ResetExpired", {}) {}
export class UsernameTaken extends Schema.TaggedError<UsernameTaken>()("UsernameTaken", {}) {}
export class SetupClosed extends Schema.TaggedError<SetupClosed>()("SetupClosed", {}) {}
export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {}) {}
export class LastAdmin extends Schema.TaggedError<LastAdmin>()("LastAdmin", {}) {}
