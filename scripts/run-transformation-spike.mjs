import { readFile } from "node:fs/promises";
import { transformPrompt, tokenCoverage } from "../src/intelligence/deterministicTransform.mjs";
const cases = JSON.parse(await readFile(new URL("../tests/fixtures/transformation-cases.json", import.meta.url), "utf8"));
let totalCoverage = 0;
console.log("SPECORS — deterministic transformation baseline");
console.log("Mode: lossless formatting only; no semantic inference or model calls.\n");
for (const item of cases) {
  const output = transformPrompt(item.input);
  const coverage = tokenCoverage(item.input, output);
  totalCoverage += coverage;
  console.log(\`[\${String(item.id).padStart(2, "0")}] \${item.category}\`);
  console.log(\`IN : \${item.input}\`);
  console.log(\`OUT: \${output.replace("\n", " — ")}\`);
  console.log(\`Token retention: \${(coverage * 100).toFixed(1)}%\n\`);
}
console.log(\`RESULT: \${cases.length}/\${cases.length} cases processed\`);
console.log(\`Mean lexical token retention: \${(totalCoverage / cases.length * 100).toFixed(1)}%\`);
console.log("Semantic fidelity: NOT CLAIMED (requires human review).");
