import { describe, expect, it, vi } from "vitest";
import { analyzeIntent } from "./engine";
import { runRefinement, type RefinementProvider } from "./refinement";

function provider(
  mode: "local" | "cloud",
  sentences: Array<{ text: string; sourceRequirementIds: string[] }>
): RefinementProvider {
  return { id: mode === "cloud" ? "cloud-demo" : "local-demo", mode, refine: vi.fn(async () => ({ sentences })) };
}

describe("runRefinement", () => {
  it("does not call a cloud provider without explicit provider-specific consent", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const cloud = provider("cloud", [{ text: "Create a profile page.", sourceRequirementIds: ["R1"] }]);
    const result = await runRefinement(analysis, cloud);
    expect(result).toMatchObject({ status: "blocked", reason: "cloud-consent-required" });
    expect(cloud.refine).not.toHaveBeenCalled();
  });

  it("rejects consent granted for a different cloud provider", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const cloud = provider("cloud", [{ text: "Create a profile page.", sourceRequirementIds: ["R1"] }]);
    const result = await runRefinement(analysis, cloud, {
      providerId: "different-provider",
      disclosureVersion: "v1",
      acceptedAt: "2026-12-28T00:00:00.000Z"
    });
    expect(result).toMatchObject({ status: "blocked", reason: "cloud-consent-provider-mismatch" });
    expect(cloud.refine).not.toHaveBeenCalled();
  });

  it("accepts source-faithful output with complete sentence-level provenance", async () => {
    const analysis = analyzeIntent("Create a profile page. Keep the current color palette.");
    const local = provider("local", [
      { text: "Create a profile page.", sourceRequirementIds: ["R1"] },
      { text: "Keep the current color palette.", sourceRequirementIds: ["R2"] }
    ]);
    const result = await runRefinement(analysis, local);
    expect(result).toMatchObject({ status: "ready", providerId: "local-demo" });
  });

  it("rejects scope expansion even when the source ID is supplied", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const local = provider("local", [
      { text: "Create a profile page with analytics.", sourceRequirementIds: ["R1"] }
    ]);
    const result = await runRefinement(analysis, local);
    expect(result).toMatchObject({ status: "blocked", reason: "invalid-provenance" });
  });

  it("rejects omitted requirements", async () => {
    const analysis = analyzeIntent("Create a profile page. Keep the current color palette.");
    const local = provider("local", [
      { text: "Create a profile page.", sourceRequirementIds: ["R1"] }
    ]);
    const result = await runRefinement(analysis, local);
    expect(result).toMatchObject({ status: "blocked", reason: "missing-requirement" });
  });

  it("rejects malformed provider output without throwing", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const malformed = {
      id: "local-malformed",
      mode: "local" as const,
      refine: vi.fn(async () => ({ sentences: null }))
    } as unknown as RefinementProvider;
    const result = await runRefinement(analysis, malformed);
    expect(result).toMatchObject({ status: "blocked", reason: "invalid-output" });
  });

  it("rejects provenance with multiple source IDs for one sentence", async () => {
    const analysis = analyzeIntent("Create a profile page. Keep the current color palette.");
    const local = provider("local", [
      { text: "Create a profile page.", sourceRequirementIds: ["R1", "R2"] },
      { text: "Keep the current color palette.", sourceRequirementIds: ["R2"] }
    ]);
    const result = await runRefinement(analysis, local);
    expect(result).toMatchObject({ status: "blocked", reason: "invalid-provenance" });
  });

  it("blocks providers when the request still needs clarification", async () => {
    const analysis = analyzeIntent("Make it better.");
    const local = provider("local", []);
    const result = await runRefinement(analysis, local);
    expect(result).toMatchObject({ status: "blocked", reason: "request-needs-clarification" });
    expect(local.refine).not.toHaveBeenCalled();
  });
});
