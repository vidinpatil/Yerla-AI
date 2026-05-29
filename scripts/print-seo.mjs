import fs from "node:fs";

const tests = [
  ["AMAZON Test 1 - Design 4265", "amz1.json"],
  ["AMAZON Test 2 - Design 4266", "amz2.json"],
  ["ETSY Test 1 - Design 4101", "etsy1.json"],
  ["ETSY Test 2 - Design 4267", "etsy2.json"],
];

for (const [name, file] of tests) {
  console.log("");
  console.log("=".repeat(72));
  console.log("  " + name);
  console.log("=".repeat(72));
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  if (j.error) {
    console.log("ERROR:", j.error);
    continue;
  }
  console.log("marketplace=" + j.marketplace + "  product=" + j.productType + "  template=" + (j.templateName || "(none)"));
  console.log("");
  console.log("--- TITLE (" + j.seo.title.length + " chars) ---");
  console.log(j.seo.title);
  console.log("");
  console.log("--- DESCRIPTION (" + j.seo.description.length + " chars) ---");
  console.log(j.seo.description);
  console.log("");
  console.log("--- BULLET POINTS (" + j.seo.bullet_points.length + ") ---");
  j.seo.bullet_points.forEach((b, i) => console.log((i + 1) + ". " + b));
  console.log("");
  console.log("--- TAGS (" + j.seo.tags.length + ") ---");
  j.seo.tags.forEach((t, i) => console.log((i + 1) + ". " + t));
}
