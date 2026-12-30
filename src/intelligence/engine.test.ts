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
    expect(result.prompt).toContain("Do not introduce requirements that are not stated above.");
  });

  it("does not silently claim ambiguous requests are ready", () => {
    const result = preparePrompt("Fix it.");
    expect(result.analysis.isActionable).toBe(false);
    expect(result.analysis.clarifications.length).toBeGreaterThan(0);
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
    expect(result.unsupportedAdditions.length).toBeGreaterThan(0);
  });

  it("rejects output that omits a source requirement", () => {
    const analysis = analyzeIntent("Create a settings page. Keep the navigation.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.missingRequirementIds.length).toBeGreaterThan(0);
  });

  it("accepts output that matches all source requirements exactly", () => {
    const analysis = analyzeIntent("Create a settings page. Keep the navigation.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page."]
    }, {
      heading: "Constraints and exclusions",
      requirementIds: ["R2"],
      lines: ["Keep the navigation."]
    }]);
    expect(result.passed).toBe(true);
  });

  it("flags unknown requirement IDs in output", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R99"],
      lines: ["Create a settings page."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.unknownRequirementIds.length).toBeGreaterThan(0);
  });

  it("flags duplicate requirement representations in output", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1", "R1"],
      lines: ["Create a settings page.", "Create a settings page."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.duplicateRequirementIds.length).toBeGreaterThan(0);
  });

  it("flags unsupported additions in output", () => {
    const analysis = analyzeIntent("Create a settings page.");
    const result = validateFidelity(analysis, [{
      heading: "Goal",
      requirementIds: ["R1"],
      lines: ["Create a settings page."]
    }, {
      heading: "Extra",
      requirementIds: [],
      lines: ["Add analytics tracking."]
    }]);
    expect(result.passed).toBe(false);
    expect(result.unsupportedAdditions.length).toBeGreaterThan(0);
  });
});