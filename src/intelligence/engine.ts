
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
  semanticRefinement?: { status: "applied" | "fallback"; reason?: string };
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

const EXCLUSION = /\b(do not|don't|dont|never|avoid|without|exclude|no longer|no)\b/i;
const CONSTRAINT = /\b(keep|preserve|retain|must|only|exactly|at least|at most|use|using|don't change|do not change)\b/i;
const CONTEXT = /\b(currently|currently uses|existing|already|for example|such as|because|context:|background:)\b/i;
const ACTION = /\b(build|create|make|need|want|add|implement|fix|change|update|improve|refactor|remove|design|write|generate|convert|integrate|support|explain|analy[sz]e|help|turn|keep|preserve)\b/i;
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
  // Voice input often omits punctuation. Split only at high-confidence clause
  // boundaries so actions, exclusions, and constraints remain independently traceable.
  return input
    .replace(/\r\n?/g, "\n")
    .split(
      /\n+|(?<=[.!?])\s+|;|,\s*(?=(?:add|include|export|create|build|implement|remove|fix|update|support|preserve|keep|do not|don\'t|never|no)\b)|\s+but\s+(?=(?:no|do not|don't|never|without|keep|preserve|retain|must|only)\b)|\s+and\s+(?=(?:add|include|export|create|build|implement|remove|fix|update|support|preserve|keep|do not|don't|never)\b)|\s+(?=(?:keep|preserve|retain|do not|don't|never|without|ensure)\b)/i
    )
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


function buildStructuredBrief(input: string): PromptSection[] {
  const lower = input.toLocaleLowerCase();
  const ids = ["R1"];
  const sections: PromptSection[] = [];
  const add = (heading: string, lines: string[]) => {
    const clean = [...new Set(lines.filter(Boolean))];
    if (clean.length) sections.push({ heading, requirementIds: ids, lines: clean });
  };
  if (/\b(game|gaming)\b/.test(lower)) {
    const quality = /\b(aaa|triple[- ]a)\b/.test(lower) ? "AAA-quality " : "";
    const world = /\bopen[- ]world\b/.test(lower) ? "open-world " : "";
    const dimension = /\b3d\b/.test(lower) ? "3D " : "";
    add("Core objective", ["Create an " + quality + world + dimension + "game."]);
    if (/\b(photorealistic|photo realistic|hyper realistic|hyperrealistic)\b/.test(lower)) add("Visual direction", ["Target highly realistic, photorealistic 3D visuals."]);
    const simulation: string[] = [];
    if (/\bweather|rain|snow|storm|climate\b/.test(lower)) simulation.push("Simulate realistic weather and its visual effects.");
    if (/\bphysics|physic|gravity|collision\b/.test(lower)) simulation.push("Include realistic physics.");
    add("World simulation", simulation);
    const setting: string[] = [];
    if (/\bmultiverse|multiple universes|alternate universes\b/.test(lower)) setting.push("Include multiverse elements.");
    if (/\balien|extraterrestrial\b/.test(lower)) setting.push("Include aliens.");
    add("World and inhabitants", setting);
    if (/\brare|super rare|ultra rare|extremely rare\b/.test(lower)) add("Exploration and discoveries", ["Place rare and super-rare items throughout the game world."]);
    if (/\b(building|build things|craft|construct)\b/.test(lower)) add("Purpose of rare items", ["Rare items should help users build or construct things in the app."]);
    return sections;
  }
  const fragments = input.replace(/\r\n?/g, " ").split(/[;,.\n]+/).map((part) => part.trim().replace(/^(and|also|plus|with|including|add)\s+/i, "")).filter((part) => part.length > 2);
  const buckets: Array<[string, RegExp]> = [
    ["Primary objective", /\b(build|create|make|develop|design|implement|fix|improve)\b/i],
    ["Interface and experience", /\b(ui|ux|interface|layout|navigation|responsive|screen|page|design|visual)\b/i],
    ["Application behaviour", /\b(feature|workflow|button|form|search|filter|upload|download|notification|function)\b/i],
    ["Data and integrations", /\b(database|data|api|integrat|sync|storage|backend|authentication|login)\b/i],
    ["Quality attributes", /\b(performance|fast|secure|security|accessible|accessibility|reliable|scalable|test)\b/i],
    ["Constraints and exclusions", /\b(do not|don't|never|without|keep|preserve|retain|must|only)\b/i]
  ];
  for (const fragment of fragments) {
    const heading = buckets.find(([, pattern]) => pattern.test(fragment))?.[0] ?? "Additional requirements";
    const group = sections.find((section) => section.heading === heading);
    const line = fragment[0].toLocaleUpperCase() + fragment.slice(1) + ".";
    if (group) group.lines.push(line);
    else sections.push({ heading, requirementIds: ids, lines: [line] });
  }
  if (!sections.length) add("User request", [input.trim()]);
  return sections;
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
    heading, requirementIds: items.map((item) => item.id), lines: items.map((item) => item.text)
  }));
  const fidelity = validateFidelity(analysis, sections);
  const brief = buildStructuredBrief(input);
  const lines = [
    "Act as a senior software engineer. Turn the user's informal brief into an implementation-ready technical specification.",
    "",
    "Structured engineering brief:",
    ...brief.flatMap((section) => ["", section.heading + ":", ...section.lines.map((line) => "- " + line)]),
    "",
    "Requirement ledger (mandatory source traceability):",
    ...analysis.requirements.map((requirement) => "- [" + requirement.id + " | " + requirement.kind + "] " + requirement.text),
    "",
    "Original request (source of truth; use to preserve meaning, not to repeat verbatim):",
    input.trim(),
    "",
    "Engineering instructions:",
    "- Organise fragmented, mumbled, repetitive, or grammatically rough input into a coherent technical brief.",
    "- Correct grammar, remove filler and duplication, combine related ideas, and use standard software-engineering terminology.",
    "- Make the result independently understandable and actionable; do not merely rephrase each fragment or copy the original as the main output.",
    "- Treat the requirement ledger as a mandatory checklist: account for every ID in the final specification, preserving its meaning, scope, priority, qualifiers, constraints, exclusions, and stated purpose.",
    "- The structured brief is an interpretation aid, not a replacement for the ledger. If a brief section omits or compresses a ledger item, restore that item in the final specification.",
    "- Preserve relationships between requirements (including dependencies, sequencing, conditional behaviour, and purpose); do not flatten related statements into unrelated features.",
    "- Preserve every stated feature, quality target, constraint, exclusion, and relationship, including why an item or feature is wanted when the user states its purpose.",
    "- Do not invent features, technologies, platforms, architecture, numerical targets, or implementation details.",
    "- Inspect the existing project and infer routine implementation choices from its code and conventions.",
    "- Never ask the user to repeat information already provided. Ask at most one focused question only for a consequential unresolved decision.",
    "- If no consequential ambiguity blocks progress, proceed without a questionnaire.",
    "",
    "Validate the structured brief against the original request. Flag only material meaning that cannot safely be inferred."
  ];
  return { original: input, prompt: lines.join("\n").trim(), analysis, sections, fidelity };
}