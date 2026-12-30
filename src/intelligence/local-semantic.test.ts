import { describe, expect, it, vi } from "vitest";
import { analyzeIntent, preparePrompt } from "./engine";
import { applySemanticSections, refineWithIndependentLocalVerifier, type LocalSemanticConfig } from "./local-semantic";

const config: LocalSemanticConfig = {
  baseUrl: "http://127.0.0.1:1234",
  engineerModel: "local-editor",
  verifierModel: "local-auditor"
};

function chatWith(editor: unknown, verifier: unknown) {
  return vi.fn(async (_model, _system, user) => {
    const parsed = JSON.parse(user) as { proposed?: unknown };
    return JSON.stringify(parsed.proposed ? verifier : editor);
  });
}

describe("independent local semantic refinement", () => {
  it("accepts a paraphrase only after a distinct verifier approves every source requirement", async () => {
    const analysis = analyzeIntent("Create a profile page. Keep the current color palette.");
    const chat = chatWith(
      { sentences: [
        { text: "Build a page for user profiles.", sourceRequirementIds: ["R1"] },
        { text: "Retain the existing color palette.", sourceRequirementIds: ["R2"] }
      ] },
      { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }
    );
    const result = await refineWithIndependentLocalVerifier(analysis, config, chat, true);
    expect(result.status).toBe("ready");
    if (result.status === "ready") {
      expect(result.sections.flatMap((section) => section.lines)).toEqual([
        "Build a page for user profiles.",
        "Retain the existing color palette."
      ]);
    }
    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[0][0]).toBe("local-editor");
    expect(chat.mock.calls[1][0]).toBe("local-auditor");
  });

  it("accepts directly implied technical wording without accepting new product scope", async () => {
    const analysis = analyzeIntent("Build an open-world game with photorealistic visuals. Include realistic weather and physics.");
    const chat = chatWith(
      { sentences: [
        { text: "Create an open-world game targeting high-fidelity photorealistic visuals.", sourceRequirementIds: ["R1"] },
        { text: "Implement realistic weather presentation and physics simulation.", sourceRequirementIds: ["R2"] }
      ] },
      { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }
    );
    const result = await refineWithIndependentLocalVerifier(analysis, config, chat, true);
    expect(result.status).toBe("ready");
  });

  it("rejects unsupported scope even when the editor supplies valid source IDs", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const chat = chatWith(
      { sentences: [{ text: "Create a profile page with analytics.", sourceRequirementIds: ["R1"] }] },
      { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["analytics"], uncertainty: [] }
    );
    expect(await refineWithIndependentLocalVerifier(analysis, config, chat, true))
      .toMatchObject({ status: "fallback", reason: "verification-rejected" });
  });

  it("rejects missing, duplicated, or unknown provenance before verification", async () => {
    const analysis = analyzeIntent("Create a profile page. Keep the current color palette.");
    const chat = chatWith(
      { sentences: [{ text: "Create a profile page.", sourceRequirementIds: ["R1"] }] },
      { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }
    );
    expect(await refineWithIndependentLocalVerifier(analysis, config, chat, true))
      .toMatchObject({ status: "fallback", reason: "invalid-output" });
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the editor and verifier are configured as the same model", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const chat = vi.fn();
    expect(await refineWithIndependentLocalVerifier(analysis, {
      ...config, verifierModel: config.engineerModel
    }, chat, true)).toMatchObject({ status: "fallback", reason: "same-model" });
    expect(chat).not.toHaveBeenCalled();
  });

  it("refuses non-loopback endpoints", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const chat = vi.fn();
    expect(await refineWithIndependentLocalVerifier(analysis, {
      ...config, baseUrl: "https://example.com"
    }, chat, true)).toMatchObject({ status: "fallback", reason: "invalid-config" });
    expect(chat).not.toHaveBeenCalled();
  });

  it("keeps deterministic prompt when the local runtime is unavailable", async () => {
    const analysis = analyzeIntent("Create a profile page.");
    const chat = vi.fn();
    expect(await refineWithIndependentLocalVerifier(analysis, config, chat, false))
      .toMatchObject({ status: "fallback", reason: "not-desktop" });
    expect(chat).not.toHaveBeenCalled();
    expect(preparePrompt(analysis.original).fidelity.passed).toBe(true);
  });

  it("applies verified sections without changing requirement coverage", async () => {
    const prompt = preparePrompt("Create a profile page. Keep the current color palette.");
    const updated = applySemanticSections(prompt, [
      { heading: "Goal", requirementIds: ["R1"], lines: ["Build a user profile page."] },
      { heading: "Constraints and exclusions", requirementIds: ["R2"], lines: ["Retain the existing color palette."] }
    ]);
    expect(updated.fidelity.passed).toBe(true);
    expect(updated.fidelity.representedRequirementCount).toBe(2);
    expect(updated.prompt).toContain("Build a user profile page.");
  });

  it("blocks rewritten sections with duplicate or unknown requirement IDs", () => {
    const prompt = preparePrompt("Create a profile page. Keep the current color palette.");
    const updated = applySemanticSections(prompt, [
      { heading: "Goal", requirementIds: ["R1", "R1", "R9"], lines: ["Build a profile page.", "Duplicate requirement.", "Invented requirement."] }
    ]);
    expect(updated.fidelity.passed).toBe(false);
    expect(updated.fidelity.duplicateRequirementIds).toContain("R1");
    expect(updated.fidelity.unknownRequirementIds).toContain("R9");
    expect(updated.fidelity.missingRequirementIds).toContain("R2");
  });

  it("blocks sections whose source IDs and rewritten lines do not align", () => {
    const prompt = preparePrompt("Create a profile page.");
    const updated = applySemanticSections(prompt, [
      { heading: "Goal", requirementIds: ["R1"], lines: [] }
    ]);
    expect(updated.fidelity.passed).toBe(false);
  });
});
