import fs from "node:fs";

const tests = [
  ["AMAZON Test 1 — Design 4265", "amazon1.result.json"],
  ["AMAZON Test 2 — Design 4266", "amazon2.result.json"],
  ["ETSY Test 1 — Design 4101", "etsy1.result.json"],
  ["ETSY Test 2 — Design 4291", "etsy2.result.json"],
];

for (const [name, file] of tests) {
  console.log("");
  console.log("=".repeat(76));
  console.log("  " + name);
  console.log("=".repeat(76));
  let j;
  try {
    j = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.log("  (no result file — design failed)");
    continue;
  }
  if (j.error) {
    console.log("  ERROR:", j.error);
    continue;
  }
  console.log("  marketplace=" + j.marketplace + "  product=" + j.productType + "  template=" + (j.templateName || "(none)"));
  console.log("");
  console.log("  TITLE (" + j.seo.title.length + " chars):");
  console.log("    " + j.seo.title);
  console.log("");
  console.log("  DESCRIPTION (" + j.seo.description.length + " chars):");
  const desc = j.seo.description;
  for (let i = 0; i < desc.length; i += 100) console.log("    " + desc.slice(i, i + 100));
  console.log("");
  console.log("  BULLET POINTS (" + j.seo.bullet_points.length + "):");
  j.seo.bullet_points.forEach((b, i) => console.log("    " + (i + 1) + ". " + b));
  console.log("");
  console.log("  TAGS (" + j.seo.tags.length + "):");
  j.seo.tags.forEach((t, i) => console.log("    " + (i + 1) + ". " + t));
}
