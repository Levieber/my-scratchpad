// How `pad` prints a note for a person. Pure but for the language, so it can be tested.
import { count, t } from "@/cli/i18n";
import type { ChangedField, FullRevision, Note, NoteDiff, Space } from "@/shared/domain";
import { plural } from "@/shared/i18n";

const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return t.cli.ago.now;
  if (s < 3600) return t.cli.ago.minutes(count(Math.floor(s / 60)));
  if (s < 86400) return t.cli.ago.hours(count(Math.floor(s / 3600)));
  return t.cli.ago.days(count(Math.floor(s / 86400)));
};

const progress = (p: { done: number; total: number }) => `${count(p.done)}/${count(p.total)}`;

const done = (n: Note) => (n.progress.total ? ` ${progress(n.progress)}` : "");

// A page with notes under it says how many, for `pad ls --parent <id>` to open next.
const under = (n: Note) => (n.subpages ? ` ${t.cli.under(count(n.subpages))}` : "");

/** One line per note, for lists. */
export const line = (n: Note) =>
  `${n.id}  ${n.title}${done(n)}${under(n)}${n.tags.length ? "  #" + n.tags.join(" #") : ""}  (${ago(n.updated_at)}, ${n.author})`;

/** A note with its header and body, for reading. */
export const full = (n: Note) =>
  `${n.title}\nid: ${n.id}${n.parent_id ? ` · ${t.cli.parentOf(n.parent_id)}` : ""} · ${t.cli.by(n.author)} · ${t.cli.updatedAt(t.cli.date.version(n.updated_at))}${
    n.tags.length ? " · #" + n.tags.join(" #") : ""
  }\n\n${n.body}`;

/** One past revision with its header and body, for reading. */
export const fullRevision = (r: FullRevision) =>
  `${r.title}\nid: ${r.note_id} · ${t.cli.revision(r.id)} · ${t.cli.by(r.author)} · ${t.cli.date.stamp(r.updated_at)}${r.tags.length ? " · #" + r.tags.join(" #") : ""}\n\n${r.body}`;

/** What changed between two revisions: its fields, then its text. */
export const diffLines = (d: NoteDiff) =>
  [
    ...Object.entries(d.changes).map(
      ([field, c]) =>
        `${t.cli.noteFields[field as ChangedField] ?? field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}`,
    ),
    d.diff.trimEnd(),
  ]
    .filter(Boolean)
    .join("\n");

/** One line per Space, for `pad spaces`. */
export const spaceLine = (s: Space) => {
  const pin = s.pinned ? `${t.cli.pinned} ` : "";
  const check = s.checklist ? `, ${progress(s.checklist)}` : "";
  const desc = s.description ? `  — ${s.description}` : "";
  return `${s.id}  ${pin}${s.title}  (${plural(t, t.cli.notes, s.note_count)}${check}, ${ago(s.last_activity_at)})${desc}`;
};
