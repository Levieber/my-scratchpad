// The first steps of a new account: the starter notes it begins with, and the checklist that ticks
// itself off as the person uses the app.
import { tasks } from "@/modules/notes/domain/checklist";
import { targetsIn } from "@/modules/notes/domain/links";
import type { LinkedNote, Note } from "@/shared/domain/domain";

export const STARTER_NAMES = ["space", "welcome", "links", "tags", "board"] as const;
export type StarterName = (typeof STARTER_NAMES)[number];

/** A starter note before it is anyone's; `under` is the starter note it is kept under. */
export type StarterText = {
  name: StarterName;
  title: string;
  tags: string[];
  body: string;
  under?: StarterName;
};

/** `POST /api/onboarding/starter`'s answer: each starter note, and whether it was made just now. */
export type StarterNote = { name: StarterName; id: string; title: string; created: boolean };
export type StarterResult = { notes: StarterNote[] };

/** What the checklist asks a new person to do, in the order it lists them. */
export const ONBOARDING_STEPS = ["tick", "edit", "tag", "link", "search"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Steps no write shows, a link followed and a search run: the app the person is in reports them. */
export const REPORTED_STEPS = ["link", "search"] as const satisfies readonly OnboardingStep[];
export type ReportedStep = (typeof REPORTED_STEPS)[number];

/** `GET /api/onboarding`: how far the person is, and the starter notes they still have. */
export type Onboarding = {
  steps: { name: OnboardingStep; done: boolean }[];
  /** Closed by the person, finished, or never started: an account from before there was one. */
  dismissed: boolean;
  notes: (LinkedNote & { name: StarterName })[];
};
export type OnboardingPatch = { dismissed?: boolean; done?: readonly ReportedStep[] };

type Written = Pick<Note, "body" | "tags">;

const NOTHING: Written = { body: "", tags: [] };
const ticked = ({ body }: Written) => tasks(body).filter((t) => t.done).length;

/** The steps a write takes, from what the note held (nothing, when it is new) to what it holds. */
export function stepsIn(before: Written | undefined, after: Written): OnboardingStep[] {
  const was = before ?? NOTHING;
  const linked = new Set(targetsIn(was.body));
  const took: Record<OnboardingStep, boolean> = {
    tick: ticked(after) > ticked(was),
    edit: true,
    // A `kind:` says what a note is for: the app sets it on a new Space or template by itself.
    tag: after.tags.some((tag) => !tag.startsWith("kind:") && !was.tags.includes(tag)),
    link: targetsIn(after.body).some((target) => !linked.has(target)),
    search: false,
  };
  return ONBOARDING_STEPS.filter((step) => took[step]);
}
