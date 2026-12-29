import { describe, expect, it } from "vitest";
import { analyzeIntent } from "./engine";
import { validateLocalRefinementSuggestion } from "./local-model";

const analysis = analyzeIntent(
  "Create a React dashboard with 3 pages.\nDo not add a payment feature."
);

describe("local refinement provenance and protected facts", () => {
  it("accepts one source-mapped suggestion per requirement when protected facts remain intact", () => {
    const result = validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard containing 3 pages.", sourceRequirementIds: ["R1"] },
        { text: "Do not add a payment feature.", sourceRequirementIds: ["R2"] }
      ]
    });

    expect(result).toHaveLength(2);
    expect(result.map((item) => item.sourceRequirementIds[0])).toEqual(["R1", "R2"]);
  });

  it("rejects omitted source requirements", () => {
    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard containing 3 pages.", sourceRequirementIds: ["R1"] }
      ]
    })).toThrow("did not preserve every source requirement");
  });

  it("rejects changed quantities", () => {
    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard containing 4 pages.", sourceRequirementIds: ["R1"] },
        { text: "Do not add a payment feature.", sourceRequirementIds: ["R2"] }
      ]
    })).toThrow("protected number");
  });

  it("rejects dropped negation", () => {
    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard containing 3 pages.", sourceRequirementIds: ["R1"] },
        { text: "Add a payment feature.", sourceRequirementIds: ["R2"] }
      ]
    })).toThrow("protected number, identifier, quoted value, or constraint");
  });

  it("rejects changed named technologies and invented technical identifiers", () => {
    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a Vue dashboard containing 3 pages.", sourceRequirementIds: ["R1"] },
        { text: "Do not add a payment feature.", sourceRequirementIds: ["R2"] }
      ]
    })).toThrow("protected number, identifier, quoted value, or constraint");

    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard with Tailwind and 3 pages.", sourceRequirementIds: ["R1"] },
        { text: "Do not add a payment feature.", sourceRequirementIds: ["R2"] }
      ]
    })).toThrow("protected number, identifier, quoted value, or constraint");
  });

  it("rejects duplicate provenance mappings", () => {
    expect(() => validateLocalRefinementSuggestion(analysis, {
      sentences: [
        { text: "Build a React dashboard containing 3 pages.", sourceRequirementIds: ["R1"] },
        { text: "Do not add a payment feature.", sourceRequirementIds: ["R1"] }
      ]
    })).toThrow("missing or duplicate source provenance");
  });
});
