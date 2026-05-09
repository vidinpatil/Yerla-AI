import {
  buildKeywordExpansionGuidance,
  curateKeywordBatchForQuality,
  normalizeKeywordCandidates,
  synthesizeCoverageKeywordFallbacks,
} from "../routes/keywordsPlanner.ts";

const trend = {
  topic: "Sandwich Gen Parent Juggling Life",
  buyer_persona:
    "Adults aged 35-55 who are simultaneously caring for aging parents and raising their own children",
  sell_reason: "Common identity, broad appeal, strong emotional resonance",
  merch_brief_json: {
    version: 1,
    productType: "t-shirt",
    coreBuyerWorld:
      "Adults simultaneously caring for aging parents and raising their own children.",
    buyerRoles: ["Sandwich generation parent", "Multi-generational caregiver"],
    buyerTensions: [
      "Loves both children and parents but feels overwhelming guilt about not doing enough for either",
      "Desires personal freedom and rest but is constantly needed by others",
      "Feels invisible or unacknowledged for their efforts, despite being crucial to their family's functioning",
    ],
    humorAngles: [
      "Self-deprecating humor about constantly being pulled in multiple directions",
      "Exaggerating the sheer volume of tasks and responsibilities",
      "Commiserating over the lack of personal time and sleep",
      "Finding the absurd in the daily demands from different generations",
    ],
    insiderJokes: [],
    keywordSeeds: ["sandwich generation", "caregiver life", "multitasking parent"],
    giftAngles: [],
    sourceMode: "scan",
  },
};

function main() {
  const guidance = buildKeywordExpansionGuidance({
    topic: trend.topic,
    buyerPersona: trend.buyer_persona,
    sellReason: trend.sell_reason,
    merchBrief: trend.merch_brief_json,
  });

  console.log("=== Guidance ===");
  console.log("buyerWorld:", JSON.stringify(guidance.buyerWorld));
  console.log("topicCore:", JSON.stringify(guidance.topicCore));
  console.log("roleSingular:", JSON.stringify(guidance.roleSingular));
  console.log("rolePlural:", JSON.stringify(guidance.rolePlural));
  console.log("\n=== Coverage bucket anchors and templates ===");
  for (const bucket of guidance.coverageBuckets) {
    console.log(`\nbucket "${bucket.id}" label="${bucket.label}"`);
    console.log("  anchor:", JSON.stringify(bucket.anchor));
    console.log("  nicheBranch:", JSON.stringify(bucket.nicheBranch));
    console.log("  phraseTemplates:");
    for (const template of bucket.phraseTemplates) {
      console.log("   ", JSON.stringify(template));
    }
  }

  console.log("\n=== synthesizeCoverageKeywordFallbacks (raw output) ===");
  const fillers = synthesizeCoverageKeywordFallbacks(guidance, [], 10);
  console.log(`Got ${fillers.length} fillers.`);
  let sawSyntheticRaw = 0;
  for (let i = 0; i < fillers.length; i += 1) {
    const filler = fillers[i];
    const reason = String(filler?.commercial_angle_reason || "");
    const hasSynthetic = reason.includes("[synthetic]");
    if (hasSynthetic) sawSyntheticRaw += 1;
    console.log(`\nfiller #${i + 1} synth=${hasSynthetic}`);
    console.log("  phrase:", JSON.stringify(filler.phrase));
    console.log("  niche_branch:", JSON.stringify(filler.niche_branch));
    console.log("  commercial_angle_reason:", JSON.stringify(reason));
  }
  console.log(`\n[synthetic] markers in raw fillers: ${sawSyntheticRaw} / ${fillers.length}`);

  console.log("\n=== After normalizeKeywordCandidates ===");
  const deduped = new Map<string, any>();
  normalizeKeywordCandidates(fillers, [trend.topic], deduped);
  const normalized = [...deduped.values()];
  let sawSyntheticNormalized = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const row = normalized[i];
    const reason = String(row?.commercial_angle_reason || "");
    const hasSynthetic = reason.includes("[synthetic]");
    if (hasSynthetic) sawSyntheticNormalized += 1;
    console.log(`\nnormalized #${i + 1} synth=${hasSynthetic}`);
    console.log("  phrase:", JSON.stringify(row.phrase));
    console.log("  commercial_angle_reason:", JSON.stringify(reason));
  }
  console.log(
    `\n[synthetic] markers after normalize: ${sawSyntheticNormalized} / ${normalized.length}`,
  );

  console.log("\n=== After curateKeywordBatchForQuality ===");
  const curated = curateKeywordBatchForQuality(guidance, normalized, 10);
  let sawSyntheticCurated = 0;
  for (const row of curated) {
    const reason = String(row?.commercial_angle_reason || "");
    if (reason.includes("[synthetic]")) sawSyntheticCurated += 1;
  }
  console.log(`[synthetic] markers after curate: ${sawSyntheticCurated} / ${curated.length}`);
}

try {
  main();
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
