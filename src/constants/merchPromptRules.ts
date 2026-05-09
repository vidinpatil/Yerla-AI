type KeywordRuleBlockParams = {
  commercialAngleList: string;
  productLabel: string;
  exampleBuyerWorld: string;
};

function buildCoreMerchPatternBlock() {
  return `MERCH MARKET SIGNALS TO USE WHEN RELEVANT:
- Micro-niche buyer worlds beat broad topics. Expand into the exact role, life-stage, job, hobby, gift recipient, local identity, or crossover the buyer actually searches.
- Winning angles: insider truth, self-own humor, profession burnout, cute-plus-adult-truth, gifting moments, micro-local specificity, and intersection/crossover identities.
- The best slogan feels like "this is SO me" or "I have to get this for ___"; avoid neutral descriptions.
- Humor should be a real buyer tension stated plainly. Do not rely on greeting-card puns, generic cleverness, or jokes that work for any niche.
- Keep every output shopper-readable, wearable, IP-safe, and specific enough that swapping the niche word would break it.`;
}

function buildGenericBanBlock() {
  return `BANNED GENERIC PATTERNS:
- "Powered by X", "Life is better with X", "Warning: Highly X", "Born to X forced to Y", "I Can't I Have X", "X Survivor", "Fueled by X and Y", "Officially a X Club", "Blessed and X Obsessed", "Embrace the X", "Unleash your X", "Journey of X", "Living my best X life", "Just a soul who loves X", "X is my therapy", "funny X shirt", "world's best X", "eat sleep X repeat", "keep calm and X".
- Fake badge-title slogans like "Official X Trainer", "Certified X Parent", "Licensed X Chaos Manager", or "Registered X Club" unless the credential itself is the insider joke.
- Generic aesthetic labels like "Retro X Vibes", "Groovy X Squad", "X Forever", "X Is My Passion".
- Raw marketplace or branch labels used as slogans: "gift for X", "X club", "X crew", "X life", "retro X", "vintage X", "weekend X", or similar buyer-search branches.
- Soft merch filler formulas like "X Mode: Activated", "X: My Co-Pilot", "Fueled by Coffee", or dead-battery jokes unless the brief's buyer truth makes that exact mechanic niche-specific and hard to swap.
- Empty identity shells like "survival squad", "chaos coordinator", "hot mess express", or similar titles unless the line adds a concrete, niche-specific punchline.
- Greeting-card pet puns like "barking passion", "pawsome", "fur-ever", or similar wordplay where the joke is only the pun.
- Setup crutches like "if you know you know", "let me explain", or "here's why"; rewrite as a plain insider truth instead.`;
}

export const BUYER_TRUTH_HUMOR_MECHANISMS = [
  { id: "self_own", label: "Self-own", cue: "the buyer admits a real habit, limit, or contradiction" },
  { id: "daily_frustration", label: "Daily frustration", cue: "a common annoying moment from the buyer's world" },
  { id: "insider_truth", label: "Insider truth", cue: "something only the niche buyer immediately recognizes" },
  { id: "giftable_identity", label: "Giftable identity", cue: "a line another person buys because it perfectly names the recipient" },
  { id: "profession_hobby_burnout", label: "Profession/hobby burnout", cue: "tired-but-proud identity from real repeated work" },
  { id: "cute_plus_adult_truth", label: "Cute plus adult truth", cue: "friendly or cute surface with a grown-up honest punchline" },
  { id: "recipient_joke", label: "Recipient joke", cue: "the humor is aimed at the wearer as a gift recipient" },
  { id: "deadpan_identity", label: "Deadpan identity", cue: "plain, dry naming of who the buyer really is" },
] as const;

export const BUYER_TRUTH_HUMOR_MECHANISM_IDS = BUYER_TRUTH_HUMOR_MECHANISMS.map((mechanism) => mechanism.id);

export function buildBuyerTruthHumorBlock() {
  return `BUYER-TRUTH HUMOR LAYER (REQUIRED):
- Every humor-led idea must first choose a real buyer tension, identity truth, repeated frustration, or gift-recipient truth.
- Return buyer_truth_used, humor_mechanism, and purchase_reason for every idea.
- buyer_truth_used must be specific enough that swapping the niche would break it.
- humor_mechanism must be one of: ${BUYER_TRUTH_HUMOR_MECHANISM_IDS.join(", ")}.
- purchase_reason must explain why a real shopper would wear it or buy it as a gift, not why the line is clever.
- The strongest humor-led ideas must be more specific than the niche label itself. If you can swap the niche words and the line still works, reject it.
- Bad: "Gardening Is My Therapy"
- Better: "My Knees Retired Before I Did"
- Better: "Retired, Still Pulling Weeds"
- Bad humor starts with a pun. Strong merch humor starts with the buyer truth, then turns it into a short wearable slogan.`;
}

export function buildKeywordMerchRulesBlock(params: KeywordRuleBlockParams) {
  return `${buildCoreMerchPatternBlock()}

KEYWORD GENERATION RULES:
1. Expand the topic into buyer-minded niche branches, not adjacent generic topics.
2. If the topic is phrase-like, too narrow, or brand-sensitive, infer the safe underlying buyer world and expand that instead.
3. Every keyword must choose a primary commercial angle from this list:
${params.commercialAngleList}
4. Return 12-18 unique phrases across at least 5 niche branches and 4 commercial angles when plausible.
5. Cover identity, humor, gifting, occasion, style/belonging, and recipient branches when the niche supports them.
6. Write natural shopper searches, not finished poster slogans or random art prompts.
7. Each phrase must be idea-generation-ready: it should naturally support at least 3 distinct slogans or visual treatments later, not just one finished joke, vague tag, or one-note art prompt.
8. Use branch lanes and coverage buckets above so the batch does not collapse into one wording family.
9. Include at least 1 intersection/crossover phrase when plausible.
10. Keep phrases aligned to ${params.productLabel.toLowerCase()} shopper intent.

${buildGenericBanBlock()}

HUMOR COVERAGE - HARD REQUIREMENT:
- If the merch brief lists any humorAngles, humorModes, buyerTensions, or insiderJokes, at least 4 returned phrases must encode one of those hooks directly in the phrase wording and use humor_sarcasm or profession_tribe as the primary angle.
- If humor intensity is strong or weird, make that minimum 5 phrases.
- The humor must live in the phrase itself; a generic pride/aesthetic phrase with humor_sarcasm selected does not count.
- Do not repeat one joke five ways. Pull distinct hooks from buyer tensions, insider jokes, self-own truth, profession burnout, cute-plus-adult-truth, or deadpan identity.
- Prefer humor branches with usable tension words for the idea generator: chaos, burnout, tiny victory, recipient joke, inside rule, self-own, or another specific buyer truth from the brief.

Example branch:
- niche_branch: "funny retired ${params.exampleBuyerWorld}"
- primary_commercial_angle: "humor_sarcasm"
- secondary_commercial_angle: "gifting"`;
}

export function buildIdeaMerchRulesBlock(productLabel: string) {
  const lowerProduct = productLabel.toLowerCase();
  return `${buildCoreMerchPatternBlock()}

IDEA GENERATION RULES:
- Every idea must follow one commercial brief and carry its niche_branch, branch_family, commercial_angle, and buyer_hook forward.
- Write the slogan as something the target buyer would actually wear or gift. Prefer 4-7 words; never exceed 10 words.
- Keep wording suited to ${lowerProduct} shoppers. Short visual-led products need shorter copy; apparel can carry stronger identity lines.
- Use the commercial angle before writing the slogan, and keep the slogan anchored to the buyer world from the brief.
- The line must not need outside explanation. Avoid slogans whose whole joke is "only X would understand this." Deliver the understood truth directly.
- If the line would work as a generic sticker-pack title, greeting card pun, or Canva quote badge, it is too weak for merch.
- Do not use the commercial search phrase, branch label, or recipient-search wording as the final slogan unless the line has been transformed into a real insider-truth statement.
- creative_direction and visualDescription must amplify the slogan with one clean focal graphic or layout move; they must not explain the joke literally, restate the sentence, or pile up clip art.
- In humor-led ideas, avoid default visual filler like a coffee cup, battery icon, heart, lightning bolt, generic badge/seal, or random stars/arrows unless that object is the specific buyer-world joke.
- Favor visual metaphors that sharpen the tension: warning gauges, contradiction meters, role-specific props in failure states, chaos stacks, paperwork piles, misfiring controls, or one scene/layout move that makes the truth funnier.
- Each idea needs a shirt test and thumbnail test: proud to wear, giftable when relevant, readable in about two seconds.
- Allow 1-2 exploratory ideas only if the buyer remains believable and the output is still wearable.

${buildGenericBanBlock()}

${buildBuyerTruthHumorBlock()}

HUMAN HUMOR RULES:
- Good humor is an insider truth, self-own, profession burnout, cute-plus-adult-truth, recipient joke, or deadpan identity that feels true to the buyer.
- Buyability and humor are not opposites; a specific human truth usually beats a generic safe pride line.
- Bad humor is a pun, a setup line like "if you know you know", a joke that works for 50 niches, or a punchline that is only the niche name.

HUMOR COVERAGE (MANDATORY - read the MERCH STRATEGY BRIEF first):
- If the brief lists any humorAngles, humorModes, buyerTensions, or insiderJokes, at least 5 of the 10 ideas must be humor-led with commercial_angle = humor_sarcasm or profession_tribe.
- If humor intensity is strong or weird, at least 6 of the 10 ideas must be humor-led.
- Each humor-led slogan must encode a buyerTension or insiderJoke from the brief, not a generic pun.
- At least the strongest 2-3 humor-led ideas must land as self-own, contradiction, insider friction, repeated lived problem, or gift-recipient truth rather than generic identity plus a cute object.
- If the niche genuinely has no humor lane, use emotional_sentimental and skip the humor minimum.

STYLE DIVERSITY:
- The 10 ideas must cover at least 4 different best_style values.
- Do not suggest any single non-recommended style more than 2 times; the Merch Strategy Brief recommended style may appear up to 4 times.
- Include at least one illustrated style, one bold graphic style, and one typographic style.
- Let the strongest 2-3 ideas stay close to the recommended style when it is the clearest commercial fit.

SLOGAN STRUCTURE DIVERSITY:
- No two slogans may use the same opening word, sentence structure, or tension type.
- Vary joke types: irony, proud identity, insider knowledge, contradiction, recipient humor, or giftable truth.

LAYOUT DIVERSITY:
- Each idea must include a composition_layout from the allowed schema list.
- No more than 2 ideas may use "Badge Crest".
- At least 2 ideas must use "Bold Typographic Stack" or "Simple Centered Text".
- At least 1 must use "Vintage Sunset Silhouette", "Illustrated Scene With Text", or "Asymmetric Character Layout".
- At least 1 must use "Half Object Half Text", "Collection Grid", or "Heartbeat Line Design".
- Match layout to the idea and commercial angle, not the other way around.`;
}
