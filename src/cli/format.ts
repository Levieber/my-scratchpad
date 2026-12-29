// How `pad` prints a note for a person. Pure, so it can be tested without a terminal.
import { type Origin, originWords } from "@/modules/access/domain/author";
import type { ListedFile, RemovedFile } from "@/modules/files/domain/schemas";
import type { Section } from "@/modules/notes/domain/parts";
import type { FullRevision, Note, NoteDiff, Space } from "@/shared/domain/domain";

const ago = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

export const day = (iso: string) => iso.slice(0, 10);

/** Who wrote something and, when it is known, through what: `claude (mcp · claude-code)`. */
export const writer = ({ author, ...from }: Partial<Origin> & { author: string }) => {
  const origin = originWords(from);
  return origin ? `${author} (${origin})` : author;
};

const done = (n: Note) => (n.progress.total ? ` ${n.progress.done}/${n.progress.total}` : "");

// A page with notes under it says how many, for `pad ls --parent <id>` to open next.
const under = (n: Note) => (n.subpages ? ` +${n.subpages} under` : "");

/** One line per note, for lists. */
export const line = (n: Note) =>
  `${n.id}  ${n.title}${done(n)}${under(n)}${n.tags.length ? "  #" + n.tags.join(" #") : ""}  (${ago(n.updated_at)}, ${n.author})`;

/** A note with its header and body, for reading. */
export const full = (n: Note) =>
  `${n.title}\nid: ${n.id}${n.parent_id ? ` · under ${n.parent_id}` : ""} · by ${writer(n)} · updated ${n.updated_at}${
    n.tags.length ? " · #" + n.tags.join(" #") : ""
  }\n\n${n.body}`;

/** One line per section, for `pad show --outline`: its name last, whole, to give to --section. */
export const sectionLine = (s: Section) =>
  `${s.from_line}-${s.to_line}  ${s.chars} chars  ${"  ".repeat(s.level - 1)}${s.name}`;

/** One past revision with its header and body, for reading. */
export const fullRevision = (r: FullRevision) =>
  `${r.title}\nid: ${r.note_id} · rev ${r.id} · by ${writer(r)} · ${r.updated_at}${r.tags.length ? " · #" + r.tags.join(" #") : ""}\n\n${r.body}`;

/** What changed between two revisions: its fields, then its text. */
export const diffLines = (d: NoteDiff) =>
  [
    ...Object.entries(d.changes).map(
      ([field, c]) => `${field}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}`,
    ),
    d.diff.trimEnd(),
  ]
    .filter(Boolean)
    .join("\n");

/** One line per Space, for `pad spaces`. */
export const spaceLine = (s: Space) => {
  const pin = s.pinned ? "[pinned] " : "";
  const notes = `${s.note_count} ${s.note_count === 1 ? "note" : "notes"}`;
  const check = s.checklist ? `, ${s.checklist.done}/${s.checklist.total}` : "";
  const desc = s.description ? `  — ${s.description}` : "";
  return `${s.id}  ${pin}${s.title}  (${notes}${check}, ${ago(s.last_activity_at)})${desc}`;
};

/** Bytes as a person reads them. */
export const size = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  const power = Math.min(Math.floor(Math.log2(bytes) / 10), units.length);
  return `${(bytes / 1024 ** power).toFixed(1).replace(/\.0$/, "")} ${units[power - 1]}`;
};

const WHERE = { note: "", trash: " (in the trash)", history: " (an older version)" };

/** One line per file, for `pad files`: what it is, then what uses it or when it goes. */
export const fileLine = (f: ListedFile) => {
  const uses = f.used_in.map((use) => `${use.title ?? use.id}${WHERE[use.where]}`);
  const fate = f.remove_at ? `unused, removed ${day(f.remove_at)}` : `in ${uses.join(", ")}`;
  return `${f.id}  ${f.name}  (${size(f.bytes)}, ${ago(f.created_at)})  ${fate}`;
};

export const removedFileLine = (f: RemovedFile) =>
  `${f.id}  ${f.name}  (${size(f.bytes)}, removed ${day(f.removed_at)}, erased from ${day(f.erase_at)})`;
