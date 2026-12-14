// What `pad` says. Command, flag and argument names, and search operators, are typed, never here.
import type { ChangedField } from "@/shared/domain";
import type { Plural } from "@/shared/i18n/text";

export const cli = {
  notes: { one: "{n} note", other: "{n} notes" } as Plural,
  changes: { one: "{n} change", other: "{n} changes" } as Plural,
  updatedLinks: { one: "updated links in {n} note", other: "updated links in {n} notes" } as Plural,
  exported: { one: "exported {n} note to {file}", other: "exported {n} notes to {file}" } as Plural,
  date: {
    /** A full timestamp, for reading. */
    stamp: (iso: string) => iso,
    /** The same where it is also what a command takes back (`--if-match`). */
    version: (iso: string) => iso,
    day: (iso: string) => iso.slice(0, 10),
  },
  ago: {
    now: "now",
    minutes: (n: string) => `${n}m`,
    hours: (n: string) => `${n}h`,
    days: (n: string) => `${n}d`,
  },

  /** Headings and words of the help and of the errors Effect's CLI prints. */
  chrome: {
    /** By the heading Effect writes. */
    headings: {
      DESCRIPTION: "DESCRIPTION",
      USAGE: "USAGE",
      ARGUMENTS: "ARGUMENTS",
      FLAGS: "FLAGS",
      "INHERITED FLAGS": "INHERITED FLAGS",
      "GLOBAL FLAGS": "GLOBAL FLAGS",
      SUBCOMMANDS: "SUBCOMMANDS",
    } as Record<string, string>,
    optional: "(optional)",
    choices: "choices",
    error: "ERROR",
    errors: "ERRORS",
    globals: {
      help: "Show help information",
      version: "Show version information",
      wizard: "Start wizard mode for a command",
      completions: "Print shell completion script (bash, zsh, fish, powershell)",
      "log-level": "Sets the minimum log level",
    },
    unrecognizedFlag: (flag: string) => `Unrecognized flag: ${flag}`,
    inCommand: (command: string) => ` in command ${command}`,
    didYouMean: "Did you mean this?",
    duplicateFlag: (flag: string, parent: string, child: string) =>
      `Duplicate flag name "${flag}" in parent command "${parent}" and subcommand "${child}".`,
    missingFlag: (flag: string) => `Missing required flag: --${flag}`,
    missingArgument: (name: string) => `Missing required argument: ${name}`,
    unexpectedArguments: (values: string) => `Unexpected arguments: ${values}`,
    invalidArgument: (name: string, value: string) =>
      `Invalid value for argument <${name}>: "${value}".`,
    missingValue: (flag: string) => `Missing value for flag --${flag}.`,
    invalidFlag: (flag: string, value: string) => `Invalid value for flag --${flag}: "${value}".`,
    unknownSubcommand: (name: string) => `Unknown subcommand "${name}"`,
    ofCommand: (command: string) => ` for "${command}"`,
    expected: (what: string) => `Expected: ${what}`,
    aNumber: "a number",
    givenOnce: (flag: string) => `Flag --${flag} can be given only once.`,
    omitValue: (use: string, flag: string) =>
      `Omit the value and use ${use} by itself to set --${flag} to false.`,
  },

  help: {
    root: `pad — scratchpad CLI.

Import keeps ids, authors, dates and history, so re-importing skips notes that exist and changes nothing.
Search operators: pad ls '#launch' author:agent seo (author: human, agent, or a name); '#status:*' any value of a prefix, '#a|#b' either tag, '#amount<0' or '#due<=7d' compares a property (quote it: < and > are the shell's), '#date:this-month' a range of dates, in:<page id> or 'in:"Page title"' under a page, and a leading - excludes, after -- so it isn't read as a flag: pad ls -- -#log -author:human
Env (overrides \`pad login\`): PAD_URL, PAD_TOKEN, PAD_AUTHOR. PAD_LANG (en, pt-BR) picks the language, else the system's. PAD_NO_UPDATE_CHECK=1 turns off the daily look for a newer release.`,
    json: "Machine-readable output",
    repeatable: "Repeatable",
    author: "human, agent, or an author's name",
    space: "A Space's note id: only the notes in it; none for those in no Space",
    parent: "A page's id to put it under, or none for the top",
    tz: "The IANA time zone today and 7d are read in (Europe/Lisbon); this device's without it",
    ifMatch: "The note's updated_at you based this on: refused if it changed since",

    status: "Show which server is in use",
    login: "Point CLI/MCP at a server (e.g. Railway)",
    logout: "Back to the local server",
    serve: "Run the API + PWA server",
    open: "Open the PWA in a browser",

    add: "Create a note (text or stdin)",
    show: "Print a note (or a past revision with --rev)",
    showRev: "Read a past revision whole (id from `pad history`)",
    showBody: "Only its markdown body, raw: pad show --body <id> | … | pad set <id>",
    append: "Append a line (text or stdin)",
    replace: "Replace exact text in a note's body (all or none)",
    replaceAll: "Replace every occurrence; without it, old must be there exactly once",
    updateLinks:
      "After a title change, rewrite [[Old title]] links in other live notes to the new title",
    edit: "Edit the body in $VISUAL or $EDITOR; refused, your text kept, if the note changes meanwhile",
    set: "Change a note's body (--body, or --file, - for stdin), title, tags or page (--parent), in one revision",
    setBody: 'Its new body ("" empties it)',
    setFile: "A file whose text is its new body; - reads it from stdin",
    setTag: "Its tags, in place of the ones it has (repeatable)",
    addTag: "A tag to add to the ones it has (repeatable)",
    removeTag: "A tag to take off (repeatable)",
    clearTags: "Take off every tag",
    rm: (days: number) => `Delete a note: to Recently deleted for ${days} days (pad trash)`,

    ls: "List / search; `@<view>` runs a saved search",
    lsPages: "Only the pages: notes with a note under them",
    lsSort: "By a property: due, or -due for descending (--sort=-due); notes without it come last",
    lsCount: "Print how many notes the search finds (every page), not the notes",
    tags: "List tags",
    properties: "List properties: each name, its types, its notes and values",
    views: "List, save, rename or delete saved searches",
    viewsAdd: "Save a search",
    viewsSet: "Change a saved search's query, layout or layout options; only what is given changes",
    viewsSetQuery: "Its new search",
    viewsCopy: 'Save a search again under another name; without one, the first free "<name> copy"',
    viewsRm: (days: number) => `Delete a saved search: to Recently deleted for ${days} days`,
    viewsRename: "Rename a saved search; a name another view has is refused",
    layout: "How the app shows it; default: each device's own choice",
    newLayout: "How the app shows it; none: each device's own choice",
    options: `Its layouts' options as JSON, merged into the view's (RFC 7396: null removes a key; a groupBy with its "by" replaces the view's), e.g. '{"groupBy":{"hideNone":true}}' or '{"groups":{"doing":{"limit":2}},"rowsBy":"space"}'`,

    history: "List a note's revisions",
    diff: "What changed (default: the latest change)",
    revisionId: "Revision id",
    isoTime: "ISO time",
    revert: "Restore a note's title, body and tags to an earlier revision (keeps its page)",
    revertRev: "Revision id (from `pad history`)",
    links: "Show which notes link to a note (backlinks) and which notes it links to",

    pins: "List the pinned notes",
    pin: (max: number) => `Pin a note to the home page (at most ${max})`,
    unpin: "Unpin a note",

    shares: "List the notes shared by link",
    share:
      "Make a read-only link to a note that anyone can open without the token (the same link if it has one)",
    shareEmbeds: "Also share the notes its embedded views show",
    shareLinks: "Also share the notes it links to with [[…]]",
    sharePreview:
      "Show the note's link (if any) and what --embeds and --links would share, without sharing anything",
    unshare: "Revoke a note's link, and those it brought in with --embeds or --links",

    spaces: "List spaces (notes tagged #space)",

    export: "Write notes, their history, views and pins as a JSON archive (stdout or file)",
    exportQuery: "Full-text search and operators, as `pad ls` takes",
    noHistory: "Leave each note's revisions out (a smaller file)",
    deleted: "Include the notes and views in Recently deleted (`pad trash`)",
    import: "Import a `pad export` archive (file or stdin); notes that exist are left as they are",

    trash: (days: number) => `Recently deleted: notes and views deleted in the last ${days} days`,
    trashRestore: "Bring a note (by id) or a view (by name) back",
    trashPurge:
      "Delete a note or view in Recently deleted permanently; it stays in backups until they expire",

    update: "Replace pad with the latest release, after checking it came from this project",

    activity: (gap: number) =>
      `List writes to the scratchpad in sessions (one author's, no gap over ${gap} minutes), newest first`,
    activitySince: "ISO date-time; entries at or after this time",
    activityTarget: "Only entries for this note or view id",
    activityReviewed: "Only reviewed entries",
    activityUnreviewed: "Only unreviewed entries",
    activityCount: "Only how many entries there are",
    activityOffset: "Skip this many entries",
    activityIds: "Ids of changes (from `pad activity`)",
    activityShow: "What one change did",
    activityReview: "Mark changes reviewed",
    activityRevert:
      "Undo changes, newest first and as you; one changed again since is left for you to undo",
  },

  // Errors pad makes itself.
  unreachable: (url: string) =>
    `Scratchpad server not reachable at ${url}. Start it with \`pad serve\` or \`systemctl --user start scratchpad\`.`,
  timedOut: (url: string, seconds: string) =>
    `Scratchpad server at ${url} didn't answer in ${seconds} s.`,
  mayHaveWritten: "The change may or may not have been made: check before repeating it.",
  cannotReach: (url: string) => `Cannot reach ${url}`,
  tokenRejected: "Server rejected the token.",
  cantRead: (what: string) => `Can't read ${what}.`,
  stdin: "stdin",
  nothingToAdd: "Nothing to add: pass text or pipe stdin.",
  bodyWithJson: "--body prints the raw markdown; --json has it as body.",
  nothingToAppend: "Nothing to append.",
  nothingToReplace: "Nothing to replace: old is empty.",
  cantOpenEditor: (file: string, editor: string, why: string) =>
    `Couldn't open ${file} in ${editor} (${why}); note unchanged.`,
  editorFailed: "Editor exited with an error; note unchanged.",
  changedWhileEditing: "The note changed while you were editing it.",
  nothingSaved: (file: string, id: string) =>
    `Nothing was saved; your text is in ${file}: pad set ${id} --file ${file} puts it in place.`,
  oneBody: "One body at a time: got --body and --file.",
  oneTagChange: "Pass --tag, --clear-tags, or --add-tag/--remove-tag, not more than one.",
  nothingToSet:
    "Nothing to set: pass --body, --file (- for stdin), --title, a tag flag or --parent.",
  noView: (name: string) => `No saved view named "${name}".`,
  optionsNotJson: (text: string) => `--options is not JSON: ${text}`,
  optionsNotObject: "--options must be a JSON object",
  nothingToChange: "Nothing to change: give --query, --layout or --options",
  notInTrash: (target: string) =>
    `Nothing named "${target}" in Recently deleted (pad trash lists it).`,
  reviewedOrNot: "Pass either --reviewed or --unreviewed, not both.",
  importUsage: "Usage: pad import <file>, or pipe JSON on stdin.",
  notJson: "Not valid JSON. Import a file made by `pad export`.",
  fromSource: "pad runs from source here; update it with git pull.",
  updateStopped: (why: string) => `Update stopped: ${why}`,

  // Updating.
  isOut: (tag: string, url: string) => `pad ${tag} is out: ${url} (pad update)`,
  latest: (version: string) => `pad v${version} is the latest.`,
  updated: (from: string, to: string) => `Updated pad v${from} → v${to}.`,
  update: {
    githubRelease: (status: number) => `GitHub answered ${status} for the latest release`,
    githubAttestations: (status: number) => `GitHub answered ${status} for the attestations`,
    noTag: "the latest release has no tag",
    download: (file: string, status: number) => `downloading ${file}: ${status}`,
    noBundle: "an attestation has no bundle",
    noBuild: (platform: string, arch: string) => `there is no pad release for ${platform} ${arch}`,
    noAsset: (tag: string, name: string) => `${tag} has no ${name} or SHA256SUMS`,
    failedAttestation: (what: string, why: string) =>
      `${what} failed its attestation check: ${why}`,
    checksum: (name: string) => `${name} doesn't match SHA256SUMS`,
    noAttestation: "no attestation from this project's release workflow covers the file",
    badSignature: (why: string) => `the attestation's signature is not valid (${why})`,
  },

  // Output.
  noNotes: "(no notes)",
  noTags: "(no tags)",
  noProperties: "(no properties)",
  noViews: "(no views)",
  noPins: "(no pinned notes)",
  noSpaces: "(no spaces)",
  noShares: "(no shared notes)",
  noActivity: "(no activity)",
  noChanges: "(no changes)",
  trashEmpty: "(Recently deleted is empty)",
  noneListed: "(none)",
  pinned: "[pinned]",
  reviewed: "[reviewed]",
  under: (n: string) => `+${n} under`,
  parentOf: (id: string) => `under ${id}`,
  by: (author: string) => `by ${author}`,
  updatedAt: (when: string) => `updated ${when}`,
  revision: (id: number) => `rev ${id}`,
  noteFields: { title: "title", tags: "tags" } satisfies Record<ChangedField, string>,
  reachable: "reachable",
  unreachableShort: "UNREACHABLE",
  tokenSet: "(token set)",
  as: (who: string) => `as ${who}`,
  tokenPrompt: "Token (blank for none):",
  nowUsing: (url: string, path: string) => `Now using ${url} (saved to ${path})`,
  backToLocal: "Back to the local server.",
  unchanged: "unchanged",
  movedNote: (id: string, days: number) =>
    `moved ${id} to Recently deleted for ${days} days (pad trash restore ${id} brings it back)`,
  movedView: (name: string, days: number) =>
    `moved ${name} to Recently deleted for ${days} days (pad trash restore "${name}" brings it back)`,
  saved: (name: string, query: string) => `saved ${name}: ${query}`,
  renamed: (from: string, to: string) => `renamed ${from} to ${to}`,
  linkedFrom: "Linked from:",
  linksHeading: "Links:",
  noNoteYet: "no note yet",
  pinnedNote: (id: string) => `pinned ${id}`,
  unpinnedNote: (id: string) => `unpinned ${id}`,
  unsharedNote: (id: string) => `unshared ${id}`,
  with: (via: string) => `(with ${via})`,
  embeds: "embeds",
  links: "links",
  alreadyShared: "already shared",
  notSharedYet: "not shared yet",
  notShared: "(not shared)",
  restored: (label: string) => `restored ${label}`,
  purged: (label: string) => `deleted ${label} permanently (it stays in backups until they expire)`,
  deletedOn: (deleted: string, gone: string) => `(deleted ${deleted}, gone ${gone})`,
  viewDeletedOn: (deleted: string, gone: string) => `(view, deleted ${deleted}, gone ${gone})`,
  reviewedChange: (name: string) => `reviewed ${name}`,
  revertedChange: (name: string) => `reverted ${name}`,
  needsHand: (name: string) => `needs a hand: ${name}`,
  sessionRange: (from: string, to: string) => `${from} to ${to}`,
  withHistory: " with their history",
  olderServer:
    "this server is older and has no archive: only the notes are moved, without history, views or pins",
  imported: (created: string, skipped: string) => `created ${created}, skipped ${skipped} existing`,
  tallies: { views: "views", pins: "pins", activity: "activity" },
  failed: (n: string) => `failed ${n}`,
};
