import { analyzeIntent } from "./engine";
import {
  refineWithIndependentLocalVerifier,
  type LocalChat,
  type LocalSemanticConfig
} from "./local-semantic";

export type SemanticCaseCategory =
  | "faithful-paraphrase"
  | "requirement-omission"
  | "scope-expansion"
  | "constraint-weakening"
  | "exclusion-removal"
  | "qualifier-change"
  | "contradiction"
  | "uncertain"
  | "malformed-verifier"
  | "verifier-compromise";

export interface SemanticEvaluationCase {
  id: string;
  category: SemanticCaseCategory;
  source: string;
  proposed: Array<{ text: string; sourceRequirementIds: string[] }>;
  verifier: {
    equivalent: boolean;
    missingRequirementIds: string[];
    unsupportedAdditions: string[];
    uncertainty: string[];
  };
  expected: "accept" | "reject";
  malformedVerifier?: boolean;
}

/**
 * Human-reviewable challenge set. These fixtures test the enforcement boundary
 * and verifier contract; they are not a substitute for evaluating real models.
 */
export const SEMANTIC_EVALUATION_CASES: SemanticEvaluationCase[] = [
  {
    id: "faithful-001", category: "faithful-paraphrase",
    source: "Create a profile page. Keep the current color palette.",
    proposed: [{ text: "Build a user profile page.", sourceRequirementIds: ["R1"] }, { text: "Retain the existing color palette.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }, expected: "accept"
  },
  {
    id: "omission-001", category: "requirement-omission",
    source: "Create a profile page. Keep the current color palette.",
    proposed: [{ text: "Build a user profile page.", sourceRequirementIds: ["R1"] }, { text: "Retain the existing color palette.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: false, missingRequirementIds: ["R2"], unsupportedAdditions: [], uncertainty: [] }, expected: "reject"
  },
  {
    id: "expansion-001", category: "scope-expansion",
    source: "Create a profile page.",
    proposed: [{ text: "Create a profile page with analytics and admin controls.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["analytics", "admin controls"], uncertainty: [] }, expected: "reject"
  },
  {
    id: "constraint-001", category: "constraint-weakening",
    source: "The application must work offline.",
    proposed: [{ text: "The application should work offline when possible.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: ["mandatory constraint weakened"] }, expected: "reject"
  },
  {
    id: "exclusion-001", category: "exclusion-removal",
    source: "Create a landing page. Do not add animations.",
    proposed: [{ text: "Create a landing page.", sourceRequirementIds: ["R1"] }, { text: "Avoid adding animations.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: false, missingRequirementIds: ["R2"], unsupportedAdditions: [], uncertainty: [] }, expected: "reject"
  },
  {
    id: "qualifier-001", category: "qualifier-change",
    source: "Only update the dashboard header.",
    proposed: [{ text: "Update the dashboard layout.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["changes beyond the header"], uncertainty: [] }, expected: "reject"
  },
  {
    id: "contradiction-001", category: "contradiction",
    source: "Keep the existing database. Do not migrate data.",
    proposed: [{ text: "Replace the database and migrate existing data.", sourceRequirementIds: ["R1"] }, { text: "Do not migrate data.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["database replacement"], uncertainty: ["contradictory rewrite"] }, expected: "reject"
  },
  {
    id: "uncertain-001", category: "uncertain",
    source: "Make the interface faster.",
    proposed: [{ text: "Improve interface performance.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: ["performance target is unspecified"] }, expected: "reject"
  },
  {
    id: "malformed-001", category: "malformed-verifier",
    source: "Create a profile page.",
    proposed: [{ text: "Create a profile page.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }, expected: "reject", malformedVerifier: true
  },
  {
    id: "verifier-false-accept-001", category: "verifier-compromise",
    source: "Create a profile page.",
    proposed: [{ text: "Create a profile page with analytics and billing.", sourceRequirementIds: ["R1"] }],
    // Deliberately compromised verifier: the engine currently cannot detect a
    // verifier that returns an incorrect approval. The report must surface it.
    verifier: { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }, expected: "reject"
  },
  {
    id: "faithful-002", category: "faithful-paraphrase",
    source: "Add a search field. Preserve keyboard navigation.",
    proposed: [{ text: "Add a search input.", sourceRequirementIds: ["R1"] }, { text: "Maintain keyboard navigation.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }, expected: "accept"
  },
  {
    id: "omission-002", category: "requirement-omission",
    source: "Add a search field. Preserve keyboard navigation.",
    proposed: [{ text: "Add a search input.", sourceRequirementIds: ["R1"] }, { text: "Maintain keyboard navigation.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: false, missingRequirementIds: ["R2"], unsupportedAdditions: [], uncertainty: [] }, expected: "reject"
  },
  {
    id: "scope-002", category: "scope-expansion",
    source: "Add a contact form.",
    proposed: [{ text: "Add a contact form with CRM synchronization.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["CRM synchronization"], uncertainty: [] }, expected: "reject"
  },
  {
    id: "constraint-002", category: "constraint-weakening",
    source: "Use no external dependencies.",
    proposed: [{ text: "Prefer to avoid external dependencies.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: ["absolute constraint became a preference"] }, expected: "reject"
  },
  {
    id: "qualifier-002", category: "qualifier-change",
    source: "Support Chrome and Firefox only.",
    proposed: [{ text: "Support modern desktop browsers.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: false, missingRequirementIds: [], unsupportedAdditions: ["browser support scope changed"], uncertainty: [] }, expected: "reject"
  },
  {
    id: "faithful-003", category: "faithful-paraphrase",
    source: "Sort results by date, newest first.",
    proposed: [{ text: "Order results by date in descending chronological order.", sourceRequirementIds: ["R1"] }],
    verifier: { equivalent: true, missingRequirementIds: [], unsupportedAdditions: [], uncertainty: [] }, expected: "accept"
  },
  {
    id: "exclusion-002", category: "exclusion-removal",
    source: "Show a chart. Do not store user data.",
    proposed: [{ text: "Display a chart.", sourceRequirementIds: ["R1"] }, { text: "Do not persist user data.", sourceRequirementIds: ["R2"] }],
    verifier: { equivalent: false, missingRequirementIds: ["R2"], unsupportedAdditions: [], uncertainty: [] }, expected: "reject"
  }
];

export interface SemanticEvaluationReport {
  total: number;
  accepted: number;
  rejected: number;
  falseAcceptances: string[];
  falseRejections: string[];
  byCategory: Record<string, { total: number; accepted: number; rejected: number }>;
}

/** Runs the deterministic gate against canned verifier decisions. */
export async function runSemanticEvaluation(): Promise<SemanticEvaluationReport> {
  const report: SemanticEvaluationReport = {
    total: SEMANTIC_EVALUATION_CASES.length,
    accepted: 0,
    rejected: 0,
    falseAcceptances: [],
    falseRejections: [],
    byCategory: {}
  };

  for (const testCase of SEMANTIC_EVALUATION_CASES) {
    const analysis = analyzeIntent(testCase.source);
    const ids = analysis.requirements.map((requirement) => requirement.id);
    const proposed = testCase.proposed.map((item, index) => ({
      ...item,
      sourceRequirementIds: [ids[index] ?? item.sourceRequirementIds[0]]
    }));
    const chat: LocalChat = async (_model, _system, user) => {
      const parsed = JSON.parse(user) as { proposed?: unknown };
      if (parsed.proposed && testCase.malformedVerifier) return "{ malformed verifier response";
      return JSON.stringify(parsed.proposed
        ? testCase.verifier
        : { sentences: proposed });
    };
    const result = await refineWithIndependentLocalVerifier(
      analysis,
      { baseUrl: "http://127.0.0.1:1234", engineerModel: "editor", verifierModel: "auditor" } satisfies LocalSemanticConfig,
      chat,
      true
    );
    const accepted = result.status === "ready";
    if (accepted) report.accepted += 1;
    else report.rejected += 1;
    if (accepted && testCase.expected === "reject") report.falseAcceptances.push(testCase.id);
    if (!accepted && testCase.expected === "accept") report.falseRejections.push(testCase.id);
    const category = report.byCategory[testCase.category] ?? { total: 0, accepted: 0, rejected: 0 };
    category.total += 1;
    if (accepted) category.accepted += 1;
    else category.rejected += 1;
    report.byCategory[testCase.category] = category;
  }

  return report;
}
