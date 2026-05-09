export const commercialAngles = [
  {
    id: "pride_identity",
    label: "Pride / Identity",
    shortLabel: "Identity",
    prompt: "Lead with self-expression, belonging, personal pride, or 'this is so me' energy.",
  },
  {
    id: "humor_sarcasm",
    label: "Humor / Sarcasm",
    shortLabel: "Humor",
    prompt: "Lead with jokes, playful exaggeration, sarcasm, irony, or relatable chaos.",
  },
  {
    id: "emotional_sentimental",
    label: "Emotional / Sentimental",
    shortLabel: "Emotional",
    prompt: "Lead with warmth, meaning, encouragement, family feeling, remembrance, or heartfelt connection.",
  },
  {
    id: "profession_tribe",
    label: "Profession / Tribe",
    shortLabel: "Tribe",
    prompt: "Lead with shared group membership, job pride, insider language, or community belonging.",
  },
  {
    id: "gifting",
    label: "Gifting",
    shortLabel: "Gift",
    prompt: "Lead with buy-for-someone-else logic: birthdays, holidays, appreciation, or perfect present language.",
  },
  {
    id: "aesthetic_lifestyle",
    label: "Aesthetic / Lifestyle",
    shortLabel: "Lifestyle",
    prompt: "Lead with mood, taste, vibe, aspirational lifestyle, fashion appeal, or visually wearable identity.",
  },
] as const;

export type CommercialAngleId = (typeof commercialAngles)[number]["id"];

const angleMap = new Map(commercialAngles.map((angle) => [angle.id, angle]));

function normalizeCommercialAngleToken(value: any) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[&/|]+/g, " ")
    .replace(/[^\w\s]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function normalizeCommercialAngle(value: any, fallback: CommercialAngleId = "pride_identity"): CommercialAngleId {
  const normalized = normalizeCommercialAngleToken(value);

  const aliases: Record<string, CommercialAngleId> = {
    pride: "pride_identity",
    identity: "pride_identity",
    pride_identity: "pride_identity",
    pride__identity: "pride_identity",
    humor: "humor_sarcasm",
    sarcasm: "humor_sarcasm",
    humor_sarcasm: "humor_sarcasm",
    emotional: "emotional_sentimental",
    sentimental: "emotional_sentimental",
    emotional_sentimental: "emotional_sentimental",
    profession: "profession_tribe",
    tribe: "profession_tribe",
    profession_tribe: "profession_tribe",
    gifting: "gifting",
    gift: "gifting",
    aesthetic: "aesthetic_lifestyle",
    lifestyle: "aesthetic_lifestyle",
    aesthetic_lifestyle: "aesthetic_lifestyle",
  };

  const labelMatch = commercialAngles.find((angle) => normalizeCommercialAngleToken(angle.label) === normalized);
  return aliases[normalized] || labelMatch?.id || fallback;
}

export function getCommercialAngleMeta(value: any) {
  const id = normalizeCommercialAngle(value);
  return angleMap.get(id) || angleMap.get("pride_identity")!;
}

export function getCommercialAngleLabel(value: any) {
  return getCommercialAngleMeta(value).label;
}

export function getCommercialAngleShortLabel(value: any) {
  return getCommercialAngleMeta(value).shortLabel;
}

export function listCommercialAngleIds() {
  return commercialAngles.map((angle) => angle.id);
}

export function listCommercialAngleLabels() {
  return commercialAngles.map((angle) => `${angle.id}: ${angle.label}`);
}

export function buildCommercialAnglePromptList() {
  return commercialAngles.map((angle) => `- ${angle.id}: ${angle.prompt}`).join("\n");
}

/**
 * Given free-form context (buyer hook, niche branch, merch brief hints), guess the most
 * commercially accurate commercial angle. Replaces the hard-coded "pride_identity" default,
 * which was sending ~40% of generic fallbacks into the weakest wearable lane for the 2026
 * market where humor + profession + gifting outperform pure identity.
 */
export function inferCommercialAngleFromContext(input: {
  buyerHook?: string;
  nicheBranch?: string;
  branchFamily?: string;
  slogan?: string;
  humorModes?: string[];
  commercialModes?: string[];
  insiderJokes?: string[];
  buyerTensions?: string[];
  giftAngles?: string[];
  humorAngles?: string[];
}): CommercialAngleId {
  const text = [
    input.buyerHook,
    input.nicheBranch,
    input.branchFamily,
    input.slogan,
    ...(input.humorModes || []),
    ...(input.commercialModes || []),
    ...(input.insiderJokes || []),
    ...(input.buyerTensions || []),
    ...(input.humorAngles || []),
  ].filter(Boolean).join(" ").toLowerCase();

  const giftSignal = (input.giftAngles || []).length > 0 ||
    /(gift|birthday|anniversary|retirement|graduation|mothers day|fathers day|valentines|christmas|stocking stuffer|for (my|her|him|dad|mom|grandma|grandpa))/.test(text);
  const humorSignal = (input.humorAngles && input.humorAngles.length > 0) ||
    (input.humorModes && input.humorModes.length > 0) ||
    /(funny|humor|joke|sarcasm|sarcastic|deadpan|self[- ]?own|self[- ]?deprecat|ironic|satire|snarky|dry humor|burnout|tired|exhausted|insider|adult truth|cute.+(truth|chaos))/.test(text);
  const professionSignal =
    /(nurse|teacher|engineer|developer|plumber|electrician|hvac|mechanic|firefighter|cop|police|lawyer|accountant|trucker|farmer|barber|chef|bartender|pilot|vet|doctor|pharmacist|welder|mason|carpenter|pastor|retired|shift worker|tradesman|union|crew|squad|team|profession|tribe|colleagues)/.test(text);
  const emotionalSignal =
    /(memorial|remembrance|grandma|grandpa|heaven|loss|grief|love you|in memory|family|mom life|dad life|hero|support|awareness|strong|warrior|survivor|proud parent|proud mom|proud dad|faith|blessed)/.test(text);
  const aestheticSignal =
    /(aesthetic|vibe|retro|vintage|y2k|cottagecore|boho|grunge|streetwear|minimal|90s|coastal|preppy|maximal|comic sans|type|typography|gradient|graphic)/.test(text);

  if (humorSignal) return "humor_sarcasm";
  if (giftSignal) return "gifting";
  if (professionSignal) return "profession_tribe";
  if (emotionalSignal) return "emotional_sentimental";
  if (aestheticSignal) return "aesthetic_lifestyle";
  return "pride_identity";
}
