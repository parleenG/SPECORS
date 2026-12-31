
import { describe, expect, it } from "vitest";
import { analyzeIntent, preparePrompt, validateFidelity } from "./engine";

describe("analyzeIntent", () => {
  it("preserves source requirements and separates constraints from exclusions", () => {
    const result = analyzeIntent("Build a settings page. Keep the existing navigation. Do not add account creation.");
    expect(result.requirements).toHaveLength(3);
    expect(result.requirements.map((item) => item.kind)).toEqual(["goal", "constraint", "exclusion"]);
    expect(result.clarifications).toHaveLength(0);
  });

  it("removes exact duplicate clauses without losing the original request", () => {
    const result = analyzeIntent("Add keyboard shortcuts. Add keyboard shortcuts.");
    expect(result.duplicateCount).toBe(1);
    expect(result.requirements).toHaveLength(1);
    expect(result.original).toBe("Add keyboard shortcuts. Add keyboard shortcuts.");
  });

  it("flags an underspecified goal without asking a duplicate pronoun question", () => {
    const result = analyzeIntent("Make it better.");
    expect(result.clarifications).toHaveLength(1);
    expect(result.clarifications[0].reason).toBe("underspecified-goal");
  });

  it("flags contradictory implementation choices", () => {
    const result = analyzeIntent("Build with TypeScript. Build with JavaScript.");
    expect(result.clarifications.some((item) => item.reason === "conflict")).toBe(true);
  });

  it("returns a safe empty result for blank input", () => {
    const result = analyzeIntent("  \n ");
    expect(result.requirements).toHaveLength(0);
    expect(result.isActionable).toBe(false);
  });
  
  it("splits lowercase dictated sentences without merging separate requirements", () => {
    const result = analyzeIntent("Create a dashboard. keep the current navigation. do not add login.");
    expect(result.requirements.map((item) => item.text)).toEqual([
      "Create a dashboard.",
      "keep the current navigation.",
      "do not add login."
    ]);
    expect(result.requirements.map((item) => item.kind)).toEqual(["goal", "constraint", "exclusion"]);
  });

  it("asks for the target when a long request starts with an unresolved pronoun", () => {
    const result = analyzeIntent("Update it to use React.");
    expect(result.clarifications.some((item) => item.reason === "ambiguous-reference")).toBe(true);
  });

  it("resolves a pronoun when exactly one earlier concrete requirement supplies context", () => {
    const result = analyzeIntent("Create a dashboard. Make it responsive.");
    expect(result.clarifications.some((item) => item.reason === "ambiguous-reference")).toBe(false);
  });

  it("asks when multiple earlier requirements could be the pronoun target", () => {
    const result = analyzeIntent("Create a dashboard. Add a settings page. Make it responsive.");
    expect(result.clarifications.some((item) => item.reason === "ambiguous-reference")).toBe(true);
  });

  it("does not mistake a demonstrative before a named noun for an unresolved reference", () => {
    const result = analyzeIntent("Create this settings page with keyboard navigation.");
    expect(result.clarifications.some((item) => item.reason === "ambiguous-reference")).toBe(false);
  });

  it("separates spoken feature, exclusion, and constraint clauses without punctuation", () => {
    const result = analyzeIntent("need login page but no social login keep colors current");
    expect(result.requirements.map((item) => item.text)).toEqual([
      "need login page", "no social login", "keep colors current"
    ]);
    expect(result.requirements.map((item) => item.kind)).toEqual(["goal", "exclusion", "constraint"]);
  });

  it("separates chained actions and a final API exclusion in dictated input", () => {
    const result = analyzeIntent("add search filter and export report but do not change existing API");
    expect(result.requirements.map((item) => item.text)).toEqual([
      "add search filter", "export report", "do not change existing API"
    ]);
    expect(result.requirements.map((item) => item.kind)).toEqual(["goal", "requirement", "exclusion"]);
  });
});

describe("preparePrompt", () => {
  it("structures the request while retaining every source clause verbatim", () => {
    const source = "Create a profile page. Keep the current color palette. Do not add social login.";
    const result = preparePrompt(source);
    expect(result.fidelity.passed).toBe(true);
    expect(result.fidelity.representedRequirementCount).toBe(3);
    for (const clause of ["Create a profile page.", "Keep the current color palette.", "Do not add social login."]) {
      expect(result.prompt).toContain(clause);
    }
    expect(result.prompt).toContain("Structured engineering brief:");
    expect(result.prompt).toContain("Act as a senior software engineer.");
    expect(result.prompt).toContain("Do not invent features, technologies, platforms, architecture, numerical targets, or implementation details.");
  });

  it("turns a broad open-world game objective into useful instructions without re-asking stated features", () => {
    const source = "Help me make a AAA game open world hyper realistic 3d photo realistic, realistic weather visuals physics, 3d, multiverse aliens rare items in the map super rare items which will help in Building things in the app";
    const result = preparePrompt(source);

    expect(result.analysis.isActionable).toBe(true);
    expect(result.analysis.clarifications).toHaveLength(0);
    expect(result.prompt).toContain("Core objective:");
    expect(result.prompt).toContain("open world");
    expect(result.prompt).toContain("realistic weather");
    expect(result.prompt).toContain("multiverse");
    expect(result.prompt).toContain("aliens");
    expect(result.prompt).toContain("super rare items");
    expect(result.prompt).toContain("Never ask the user to repeat information already provided.");
    expect(result.prompt).toContain("Inspect the existing project and infer routine implementation choices from its code and conventions.");
    expect(result.prompt).toContain("Ask at most one focused question only for a consequential unresolved decision.");
    expect(result.prompt).not.toContain("If a material detail is unclear, ask before making assumptions.");
    expect(result.fidelity.passed).toBe(true);
  });

  it("organises fragmented spoken game ideas into a technical brief instead of repeating them", () => {
    const source = "Help me make a AAA game open world hyper realistic 3d photo realistic, realistic weather visuals physics, 3d, multiverse aliens rare items in the map super rare items which will help in Building things in the app";
    const result = preparePrompt(source);
    const brief = result.prompt.split("Original request (source of truth")[0];

    expect(brief).toContain("Core objective:");
    expect(brief).toContain("Create an AAA-quality open-world 3D game.");
    expect(brief).toContain("Visual direction:");
    expect(brief).toContain("Target highly realistic, photorealistic 3D visuals.");
    expect(brief).toContain("Simulate realistic weather and its visual effects.");
    expect(brief).toContain("Include realistic physics.");
    expect(brief).toContain("World and inhabitants:");
    expect(brief).toContain("Include multiverse elements.");
    expect(brief).toContain("Include aliens.");
    expect(brief).toContain("Place rare and super-rare items throughout the game world.");
    expect(brief).toContain("Rare items should help users build or construct things in the app.");
    expect(result.prompt).toContain(source);
    expect(result.analysis.isActionable).toBe(true);
  });

  it("does not silently claim ambiguous requests are ready", () => {
    const result = preparePrompt("Fix it.");
    expect(result.analysis.isActionable).toBe(false);
    expect(result.analysis.clarifications.length).toBeGreaterThan(0);
  });

  it("includes every extracted source clause in a traceable requirement ledger", () => {
    const source = "Create a dashboard. Keep the current navigation. Do not add social login.";
    const result = preparePrompt(source);
    const ledger = result.prompt.split("Requirement ledger (mandatory source traceability):")[1]
      .split("Original request (source of truth")[0];

    expect(ledger).toContain("[R1 | goal] Create a dashboard.");
    expect(ledger).toContain("[R2 | constraint] Keep the current navigation.");
    expect(ledger).toContain("[R3 | exclusion] Do not add social login.");
    expect(result.analysis.requirements.every((requirement) => ledger.includes(requirement.id))).toBe(true);
  });

  it("keeps requirements omitted by a domain-specific summary visible to the receiving coding assistant", () => {
    const source = "Build an open-world game with realistic weather, alien factions, accessibility options, and no online-only requirement.";
    const result = preparePrompt(source);
    const ledger = result.prompt.split("Requirement ledger (mandatory source traceability):")[1]
      .split("Original request (source of truth")[0];

    for (const requirement of result.analysis.requirements) {
      expect(ledger).toContain("[" + requirement.id + " | " + requirement.kind + "]");
      expect(ledger).toContain(requirement.text);
    }
    expect(result.prompt).toContain("The structured brief is an interpretation aid, not a replacement for the ledger.");
  });
});

describe("validateFidelity", () => {
  it("rejects output that changes a source requirement", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page with analytics."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.unsupportedAdditions).toContain("Create a settings page with analytics.");
  });

  it("rejects omitted source requirements", () => {
    const analysis = analyzeIntent("Create a settings page. Keep the current navigation.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.missingRequirementIds).toEqual(["R2"]);
  });

  it("rejects duplicated and unknown source identifiers", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [
      { heading: "Goal", requirementIds: ["R1"], lines: ["Create a settings page."] },
      { heading: "Other", requirementIds: ["R1", "R9"], lines: ["Create a settings page.", "Invented request."] }
    ]);
    expect(result.passed).toBe(false);
    expect(result.duplicateRequirementIds).toEqual(["R1"]);
    expect(result.unknownRequirementIds).toEqual(["R9"]);
  });

  it("rejects extra output lines that have no source requirement", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page.", "Add analytics."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.unsupportedAdditions).toContain("Add analytics.");
  });
});