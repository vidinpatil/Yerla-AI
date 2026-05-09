// Shared phrase-formula menu used by the keyword, brief, and idea stages.
// Centralized so all three pipelines pull from the same set of patterns —
// the goal is variety across a single batch (no repeated formula shape) AND
// consistency of vocabulary across stages. Adding a new pattern here makes it
// available everywhere automatically; nothing else needs to change.
//
// IMPORTANT: this list is INTENTIONALLY broad. Different niches reward
// different formulas, and forcing one shape produces monotonous batches.
// The downstream prompts ask the model to MIX formulas, not pick one.

export type PhraseFormula = {
  /** Short id used internally — keep stable, prompts reference it by label. */
  id: string;
  /** Human-readable label for prompts. */
  label: string;
  /** One-line structural description (the recipe). */
  structure: string;
  /** Concrete example a model should pattern-match. */
  example: string;
  /** When this pattern is the strongest pick (a hint, not a hard rule). */
  bestWhen: string;
};

export const PHRASE_FORMULAS: readonly PhraseFormula[] = [
  {
    id: "specific_truth_twist",
    label: "[specific person] + [emotional truth] + [twist]",
    structure: "Name a specific buyer role, state a real emotional truth they live, end on a small twist or self-aware admission.",
    example: "ER nurse running on coffee and chaos",
    bestWhen: "Profession × daily-truth niches: nurses, teachers, IT, HVAC, retail.",
  },
  {
    id: "unexpected_pairing",
    label: "[unexpected pairing] (intersection / crossover)",
    structure: "Pair two identities the same buyer holds — the mismatch IS the joke.",
    example: "Introvert at a wedding; Corgi mom + ramen addict; Pickleball grandma",
    bestWhen: "Hobby × identity, profession × hobby, life-stage × interest.",
  },
  {
    id: "wordplay_pun",
    label: "[wordplay / pun on the niche]",
    structure: "Turn niche-specific jargon into a self-aware play on words. Must NOT be a generic greeting-card pun — the joke must be insider.",
    example: "I Don't Have Patience — I'm a Nurse, I Have PATIENTS",
    bestWhen: "Niches with rich insider vocabulary (medical, legal, music, sports terms).",
  },
  {
    id: "insider_phrase",
    label: "[insider phrase only the niche understands]",
    structure: "Write something only people inside this world would instantly recognize as TRUE. Outsiders don't fully get it; insiders nod.",
    example: "I Tried Turning It Off And On Again — That's My Whole Career",
    bestWhen: "Tight subcultures with shared experience (IT, retail, healthcare, gaming, hobby communities).",
  },
  {
    id: "brutal_honest",
    label: "[brutally honest one-liner / self-own]",
    structure: "Admit the unflattering truth out loud. Wearer is signalling 'yes, this is me, and I'm fine with it.'",
    example: "Spent More on Lure Than Fish in 10 Years",
    bestWhen: "Hobbies with sunk-cost humor: fishing, golf, crafts, gaming, gear obsessions.",
  },
  {
    id: "hyper_specific_moment",
    label: "[hyper-specific moment in time]",
    structure: "Capture an exact moment the buyer instantly recognizes — too specific to be generic, too universal to feel forced.",
    example: "Me at 3am rethinking a text from 2019",
    bestWhen: "Relatable life-stage humor, introvert/anxiety jokes, parent humor, late-night thoughts.",
  },
  {
    id: "cute_plus_truth",
    label: "[cute framing] + [adult truth underneath]",
    structure: "Soft, kawaii, or wholesome visual framing carrying a tired or spicy underlying line.",
    example: "Smol Bean With Big Burnout; Looks Like a Hug, Acts Like a Boundary",
    bestWhen: "Parents, introverts, pet owners, anyone who reads as 'sweet but exhausted'.",
  },
  {
    id: "deadpan_identity",
    label: "[deadpan identity declaration]",
    structure: "A flat, confident statement of identity that earns a smile because of how matter-of-fact it is.",
    example: "Retired Nurse: Still Judging Your Symptoms",
    bestWhen: "Strong-identity niches with quiet confidence: retired professionals, dog moms/dads, micro-locals.",
  },
  {
    id: "two_truths_tension",
    label: "[two contradicting truths from the same person]",
    structure: "Two lines or halves that capture a real internal contradiction — body vs. mind, want vs. should, love vs. tired-of.",
    example: "My Paddle Says Game On, My Eyes Say ZZZ",
    bestWhen: "Hobby burnout, parent fatigue, fitness-tired humor — anywhere there's a clear internal tension.",
  },
  {
    id: "gift_recipient_pov",
    label: "[gift recipient POV — 'whoever gave me this GETS me']",
    structure: "Write from the recipient's perspective: a phrase that feels personally seen. Ideal for gift-led briefs.",
    example: "Best Dog Mom Except for All the Dog Hair",
    bestWhen: "Gift-driven niches: retirement, new-grandma, teacher gifts, milestone birthdays.",
  },
  {
    id: "micro_local",
    label: "[micro-local signal]",
    structure: "Use area codes, state slang, landmark shorthand, school mascots, or hyper-local references the in-group instantly recognizes.",
    example: "559 Raised Me; Outer Sunset Energy; Built in Buffalo",
    bestWhen: "Place-pride niches; only when the niche actually has a real local hook.",
  },
] as const;

/**
 * Render the formula menu as a prompt block. Used by keyword, brief, and idea
 * stages. The downstream prompt should add a "vary the formulas — don't repeat
 * the same shape" instruction; this helper just lays out the menu.
 */
export function buildPhraseFormulaMenuBlock(): string {
  return PHRASE_FORMULAS.map((formula, index) => (
    `${index + 1}. ${formula.label}\n   - Recipe: ${formula.structure}\n   - Example: ${formula.example}\n   - Best when: ${formula.bestWhen}`
  )).join("\n\n");
}

/**
 * Compact one-line summary for places where the full menu would bloat a prompt.
 */
export function buildPhraseFormulaShortList(): string {
  return PHRASE_FORMULAS.map((formula) => `- ${formula.label}`).join("\n");
}

/**
 * Anti-repetition rule that tells the model to MIX formulas. Designed to be
 * appended after the menu in any prompt that asks for a batch of items.
 */
export const PHRASE_FORMULA_VARIETY_RULE = (
  `FORMULA VARIETY (mandatory): Across the batch, MIX formulas from the menu above. ` +
  `Never use the same formula shape more than twice in a row, and never let a single formula dominate ` +
  `more than ~30% of the batch. Boring, monotonous batches kill conversion — buyers scroll past stores ` +
  `where every shirt sounds identical. Pick the formula that best fits each individual idea, but treat ` +
  `the batch as a whole and rotate the shapes. If you find yourself defaulting to one formula, force ` +
  `yourself to use 2-3 different ones from the menu next.`
);
