export type ActivityItem = {
  id: string;
  actorKind: "agent" | "human" | "schedule";
  actorLabel: string;
  client: string;
  when: string;
  space: string;
  summary: string;
  reviewed: boolean;
  reverted?: boolean;
  changes: {
    target: string;
    action: "edited" | "created" | "moved" | "appended";
    added: string[];
    removed: string[];
  }[];
};

export type ProjectLogNote = {
  id: string;
  title: string;
  space: string;
  lines: { time: string; actor: string; text: string }[];
};

export const INITIAL_ACTIVITY: ActivityItem[] = [
  {
    id: "act-1",
    actorKind: "agent",
    actorLabel: "claude-code",
    client: "mcp",
    when: "12m ago",
    space: "Autumn Release",
    summary: "Updated release checklist and appended mobile layout findings (2 notes)",
    reviewed: false,
    changes: [
      {
        target: "Autumn Release — Go/No-Go checklist",
        action: "edited",
        added: ["- [x] Verified 320 px layout on Finances ledger table"],
        removed: ["- [ ] Verify 320 px layout on Finances ledger table"],
      },
      {
        target: "Log: Autumn Release — mobile layout sweep",
        action: "appended",
        added: ["14:18 — Checked 320 px & 390 px in light and dark; zero horizontal overflow."],
        removed: [],
      },
    ],
  },
  {
    id: "act-2",
    actorKind: "human",
    actorLabel: "You",
    client: "pwa",
    when: "18m ago",
    space: "Money",
    summary: "Recorded Coffee beans & bakery (-R$ 68.50) via pad-form",
    reviewed: true,
    changes: [
      {
        target: "Coffee beans & bakery",
        action: "created",
        added: ["#entry #category:food #account:checking #amount:brl-68.50"],
        removed: [],
      },
    ],
  },
  {
    id: "act-3",
    actorKind: "agent",
    actorLabel: "codex",
    client: "pad",
    when: "45m ago",
    space: "Money",
    summary: "Logged USD cloud hosting invoice as pending for review",
    reviewed: false,
    changes: [
      {
        target: "Cloud hosting invoice (USD)",
        action: "created",
        added: ["#entry #category:software #amount:usd-24 #status:pending"],
        removed: [],
      },
    ],
  },
  {
    id: "act-4",
    actorKind: "schedule",
    actorLabel: "schedule",
    client: "recurring",
    when: "Today 06:00",
    space: "Money",
    summary: "Created recurring note “Rent — May 2027” from monthly template",
    reviewed: true,
    changes: [
      {
        target: "Rent — May 2027",
        action: "created",
        added: ["#entry #category:home #amount:brl-2450"],
        removed: [],
      },
    ],
  },
];

export const INITIAL_LOGS: ProjectLogNote[] = [
  {
    id: "log-1",
    title: "Log: Autumn Release",
    space: "Autumn Release",
    lines: [
      {
        time: "14:18",
        actor: "claude-code",
        text: "Checked 320 px & 390 px in light and dark; zero horizontal overflow.",
      },
      {
        time: "11:05",
        actor: "You",
        text: "Approved Waiter’s pad direction; asked to stress-test Finances and Activity.",
      },
      {
        time: "09:40",
        actor: "codex",
        text: "Benchmarked tag table indexes with 2 000 synthetic notes.",
      },
    ],
  },
  {
    id: "log-2",
    title: "Log: Money Reconciliation",
    space: "Money",
    lines: [
      {
        time: "13:50",
        actor: "You",
        text: "Matched April checking statement to the cent; waiting on May card PDF.",
      },
      {
        time: "Yesterday",
        actor: "claude-code",
        text: "Categorized 4 recurring subscriptions; left international charge pending.",
      },
    ],
  },
];
