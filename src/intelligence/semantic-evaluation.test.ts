import { describe, expect, it } from "vitest";
import { runSemanticEvaluation, SEMANTIC_EVALUATION_CASES } from "./semantic-evaluation";

describe("semantic verification evaluation corpus", () => {
  it("covers faithful rewrites and adversarial semantic drift categories", () => {
    const categories = new Set(SEMANTIC_EVALUATION_CASES.map((item) => item.category));
    expect(SEMANTIC_EVALUATION_CASES.length).toBeGreaterThanOrEqual(15);
    for (const category of [
      "faithful-paraphrase", "requirement-omission", "scope-expansion",
      "constraint-weakening", "exclusion-removal", "qualifier-change",
      "contradiction", "uncertain", "malformed-verifier"
    ]) expect(categories.has(category as never)).toBe(true);
  });

  it("reports fixture outcomes and exposes a verifier false-acceptance limitation", async () => {
    const report = await runSemanticEvaluation();
    expect(report.total).toBe(SEMANTIC_EVALUATION_CASES.length);
    expect(report.accepted + report.rejected).toBe(report.total);
    expect(report.falseRejections).toEqual([]);
    // A deliberately compromised verifier approves a scope-expanding rewrite.
    // This is a known limitation of trusting model-generated verification.
    expect(report.falseAcceptances).toContain("verifier-false-accept-001");
  });
});
