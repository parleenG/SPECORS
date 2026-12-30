
export type RequirementKind = "goal" | "requirement" | "constraint" | "exclusion" | "context";

export interface SourceRequirement {
  id: string;
  text: string;
  kind: RequirementKind;
  sourceIndex: number;
}

export interface Clarification {
  id: string;
  message: string;
  reason: "missing-target" | "ambiguous-reference" | "conflict" | "underspecified-goal";
  relatedRequirementIds: string[];
}

export interface IntentAnalysis {
  original: string;
  normalized: string;
  goal: string | null;
  requirements: SourceRequirement[];
  clarifications: Clarification[];
  duplicateCount: number;
  isActionable: boolean;
}

export interface PromptSection {
  heading: string;
  requirementIds: string[];
  lines: string[];
}

export interface PreparedPrompt {
  original: string;
  prompt: string;
  analysis: IntentAnalysis;
  sections: PromptSection[];
  fidelity: {
    sourceRequirementCount: number;
    representedRequirementCount: number;
    missingRequirementIds: string[];
    duplicateRequirementIds: string[];
    unknownRequirementIds: string[];
    unsupportedAdditions: string[];
    passed: boolean;
  };
}

const EXCLUSION = /\b(do not|don't|dont|never|avoid|without|exclude|no longer)\b/i;
const CONSTRAINT = /\b(keep|preserve|retain|must|only|exactly|at least|at most|use|using|don't change|do not change)\b/i;
const CONTEXT = /\b(currently|currently uses|existing|already|for example|such as|because|context:|background:)\b/i;
const ACTION = /\b(build|create|make|add|implement|fix|change|update|improve|refactor|remove|design|write|generate|convert|integrate|support|explain|analy[sz]e|help|turn|keep|preserve)\b/i;
const VAGUE_GOAL = /\b(make it better|make this better|improve it|fix it|make it good|make it modern|make it professional|make it faster|make it secure|make it user[- ]friendly)\b/i;
const AMBIGUOUS_REFERENCE = /\b(it|they|them)\b|\b(this|that)\s+(?:is|was|looks|seems|works|does|should|needs|must|can|could|will|won't|doesn't|isn't|wasn't)\b/i;
const AMBIGUOUS_REFERENCE_TOKEN = /\b(it|they|them|this|that)\b/i;
const CONFLICT_PATTERNS: Array<[RegExp, RegExp, string]> = [
  [/\b(use|build with|implement in)\s+(typescript|ts)\b/i, /\b(use|build with|implement in)\s+(javascript|js)\b/i, "The request names both TypeScript and JavaScript as implementation choices."],
  [/\b(keep|preserve|retain)\b[^.\n]*\b(layout|design|structure)\b/i, /\b(replace|redesign|rebuild)\b[^.\n]*\b(layout|design|structure)\b/i, "The request appears to both preserve and replace the same design or structure."],
  [/\b(do not|don't|never)\s+add\b/i, /\b(add|include|introduce)\b/i, "The request appears to both prohibit and request adding something."]
];

function cleanLine(value: string): string {
  return value.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim();
}

function splitRequirements(input: string): string[] {
  return input
    .replace(/\r\n?/g, "\n")
    .split(/\n+|(?<=[.!?])\s+/)
    .map(cleanLine)
    .filter(Boolean);
}

function normalizedKey(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function classify(text: string, index: number): RequirementKind {
  if (index === 0 && ACTION.test(text) && !EXCLUSION.test(text)) return "goal";
  if (EXCLUSION.test(text)) return "exclusion";
  if (CONSTRAINT.test(text)) return "constraint";
  if (CONTEXT.test(text)) return "context";
  return "requirement";
}

function hasConcreteSubject(text: string): boolean {
  const words = text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length >= 3
    && !/^(it|this|that|they|them)\b/i.test(text)
    && !/^(please\s+)?(help|fix|update|change|improve|make|do)\s+(me|it|this|that)\b/i.test(text);
}

function findClarifications(requirements: SourceRequirement[]): Clarification[] {
  const questions: Clarification[] = [];
  const first = requirements[0];

  if (first && VAGUE_GOAL.test(first.text) && !requirements.some((item) => item.kind === "context")) {
    questions.push({
      id: "clarify-goal",
      message: "What specific part should change, and what would a successful result look like?",
      reason: "underspecified-goal",
      relatedRequirementIds: [first.id]
    });
  } else if (first && !hasConcreteSubject(first.text) && !ACTION.test(first.text)) {
    questions.push({
      id: "clarify-target",
      message: "What should SPECORS help you change or create?",
      reason: "missing-target",
      relatedRequirementIds: [first.id]
    });
  }

  requirements.forEach((item, index) => {
    // The vague-goal clarification already asks the user to identify the target;
    // a second pronoun question for the same first clause would be redundant.
    if (index === 0 && VAGUE_GOAL.test(item.text)) return;
    if (!AMBIGUOUS_REFERENCE.test(item.text)) return;

    // A long sentence can still contain an unresolved pronoun. Treat the reference
    // as resolved only when exactly one earlier concrete requirement supplies context.
    const priorConcrete = requirements
      .slice(0, index)
      .filter((candidate) => hasConcreteSubject(candidate.text) && !AMBIGUOUS_REFERENCE.test(candidate.text));

    if (priorConcrete.length === 1) return;

    const token = item.text.match(AMBIGUOUS_REFERENCE_TOKEN)?.[0] ?? "this";
    questions.push({
      id: `clarify-reference-${item.id}`,
      message: `What does “${token}” refer to here?`,
      reason: "ambiguous-reference",
      relatedRequirementIds: [item.id, ...priorConcrete.map((candidate) => candidate.id)]
    });
  });

  for (const [left, right, message] of CONFLICT_PATTERNS) {
    const leftMatch = requirements.find((item) => left.test(item.text));
    const rightMatch = requirements.find((item) => item.id !== leftMatch?.id && right.test(item.text));
    if (leftMatch && rightMatch) {
      questions.push({
        id: `conflict-${questions.length + 1}`,
        message,
        reason: "conflict",
        relatedRequirementIds: [leftMatch.id, rightMatch.id]
      });
    }
  }

  // Avoid asking duplicate questions when the same phrase occurs in multiple clauses.
  const seen = new Set<string>();
  return questions.filter((question) => {
    const key = normalizedKey(question.message);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Local, deterministic extraction. It never calls a model or sends content over the network.
 * It deliberately preserves source wording until a separately disclosed refinement provider
 * is configured and the user approves that processing.
 */
export function analyzeIntent(input: string): IntentAnalysis {
  const original = input;
  const normalized = input.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
  const clauses = splitRequirements(normalized);
  const seen = new Set<string>();
  let duplicateCount = 0;

  const requirements: SourceRequirement[] = [];
  clauses.forEach((text, sourceIndex) => {
    const key = normalizedKey(text);
    if (!key || seen.has(key)) {
      duplicateCount += 1;
      return;
    }
    seen.add(key);
    requirements.push({
      id: "R" + (requirements.length + 1),
      text,
      kind: classify(text, sourceIndex),
      sourceIndex
    });
  });

  const goal = requirements.find((item) => item.kind === "goal")?.text ?? requirements[0]?.text ?? null;
  const clarifications = findClarifications(requirements);

  return {
    original,
    normalized,
    goal,
    requirements,
    clarifications,
    duplicateCount,
    isActionable: requirements.length > 0 && clarifications.length === 0
  };
}

function sectionFor(kind: RequirementKind): string {
  if (kind === "goal") return "Goal";
  if (kind === "constraint" || kind === "exclusion") return "Constraints and exclusions";
  if (kind === "context") return "Context supplied";
  return "Requirements";
}

export function validateFidelity(analysis: IntentAnalysis, sections: PromptSection[]) {
  const sourceById = new Map(analysis.requirements.map((item) => [item.id, item.text]));
  const represented = new Set<string>();
  const duplicateRequirementIds = new Set<string>();
  const unknownRequirementIds = new Set<string>();
  const unsupportedAdditions: string[] = [];

  for (const section of sections) {
    const rowCount = Math.max(section.requirementIds.length, section.lines.length);
    for (let index = 0; index < rowCount; index += 1) {
      const id = section.requirementIds[index];
      const outputText = section.lines[index];

      if (id === undefined) {
        if (outputText) unsupportedAdditions.push(outputText);
        continue;
      }

      const sourceText = sourceById.get(id);
      if (sourceText === undefined) {
        unknownRequirementIds.add(id);
        if (outputText) unsupportedAdditions.push(outputText);
        continue;
      }

      if (represented.has(id)) duplicateRequirementIds.add(id);
      if (outputText !== sourceText) {
        if (outputText) unsupportedAdditions.push(outputText);
        continue;
      }
      represented.add(id);
    }
  }

  const missingRequirementIds = analysis.requirements
    .filter((item) => !represented.has(item.id))
    .map((item) => item.id);
  const representedRequirementCount = analysis.requirements.length - missingRequirementIds.length;
  const duplicateIds = [...duplicateRequirementIds];
  const unknownIds = [...unknownRequirementIds];
  return {
    sourceRequirementCount: analysis.requirements.length,
    representedRequirementCount,
    missingRequirementIds,
    duplicateRequirementIds: duplicateIds,
    unknownRequirementIds: unknownIds,
    unsupportedAdditions,
    passed: missingRequirementIds.length === 0
      && duplicateIds.length === 0
      && unknownIds.length === 0
      && unsupportedAdditions.length === 0
  };
}

export function preparePrompt(input: string): PreparedPrompt {
  const analysis = analyzeIntent(input);
  const grouped = new Map<string, SourceRequirement[]>();

  for (const requirement of analysis.requirements) {
    const heading = sectionFor(requirement.kind);
    const group = grouped.get(heading) ?? [];
    group.push(requirement);
    grouped.set(heading, group);
  }

  const sections: PromptSection[] = Array.from(grouped.entries()).map(([heading, items]) => ({
    heading,
    requirementIds: items.map((item) => item.id),
    lines: items.map((item) => item.text)
  }));

  const fidelity = validateFidelity(analysis, sections);
  const lines = [
    "Act as a senior implementation partner. Understand the complete objective before proposing or making changes.",
    "",
    "Primary objective:",
    analysis.goal ?? "Use the complete request below as the objective.",
    "",
    "Additional explicit requirements and constraints:",
    ...sections.filter((section) => section.heading !== "Goal").flatMap((section) => ["", `${section.heading}:`, ...section.lines.map((line) => `- ${line}`)]),
    "The objective and requirements above define the complete user-requested scope.",
    "",
    "Interpretation and execution rules:",
    "- Translate the user's natural-language objective into clear, technically precise instructions. Do not merely copy the request and call it a completed prompt.",
    "- Preserve every explicitly requested feature, quality target, constraint, exclusion, and relationship between requirements.",
    "- Do not add product features, scope, technologies, platforms, architecture, or commitments that the user did not request.",
    "- Do not ask the user to repeat, confirm, or choose something they have already specified.",
    "- Inspect the existing project and its established stack before asking about implementation details that the repository can answer.",
    "- Use established project conventions for routine, reversible implementation choices. Do not interrupt the user for low-impact details.",
    "- Ask one concise, specific question only when a genuinely material decision remains unresolved, cannot be determined from the project context, and would change the implementation substantially. Do not guess that decision.",
    "- If no such blocker exists, proceed with the request rather than generating a questionnaire.",
    "- Turn broad quality descriptions into clear, testable acceptance criteria only when those criteria are directly implied by the user's words. Do not use quality adjectives as empty marketing language.",
    "",
    "Before finishing, check the proposed instructions against the complete source request. Report any unresolved material ambiguity separately; never silently omit or reinterpret it."
  ];

  return {
    original: input,
    prompt: lines.join("\n").trim(),
    analysis,
    sections,
    fidelity
  };
}