import { invoke, isTauri } from "@tauri-apps/api/core";
import type { IntentAnalysis, PreparedPrompt, PromptSection } from "./engine";

export interface LocalSemanticConfig {
  baseUrl: string;
  engineerModel: string;
  verifierModel: string;
}

export interface SemanticSentence {
  text: string;
  sourceRequirementIds: string[];
}

export interface SemanticVerification {
  equivalent: boolean;
  missingRequirementIds: string[];
  unsupportedAdditions: string[];
  uncertainty: string[];
}

export type LocalChat = (model: string, system: string, user: string) => Promise<string>;

export type SemanticRefinementResult =
  | { status: "ready"; sections: PromptSection[]; verification: SemanticVerification }
  | { status: "fallback"; reason: "not-desktop" | "invalid-config" | "same-model" | "provider-failed" | "invalid-output" | "verification-rejected" };

const ENGINEER_SYSTEM = `You are SPECORS, an intent-preserving technical brief editor. Convert the user's natural-language request into clear, technically precise wording that a coding assistant can act on.
Rules:
- Understand the whole request as one objective; do not merely copy it or turn it into a generic template.
- Preserve every explicitly stated feature, quality target, constraint, exclusion, qualifier, and relationship.
- You may unpack a broad quality term into concise, testable wording only when the interpretation is directly implied by the source (for example, express "photorealistic visuals" as a high-fidelity visual-quality target). Do not invent numerical targets or implementation details.
- Never add product features, platforms, technologies, architecture, scope, acceptance criteria unrelated to the stated objective, or implementation choices.
- Do not ask the user to repeat or confirm details already present in the request.
- Preserve exclusions and constraints with their original force; never weaken or omit them.
- Keep each rewritten sentence traceable to exactly one source requirement ID. Do not combine unrelated requirements.
- Return JSON only: {"sentences":[{"text":"...","sourceRequirementIds":["R1"]}]}.
- Every source requirement ID must be represented exactly once. Do not emit markdown fences or commentary.`;

const VERIFIER_SYSTEM = `You are an independent semantic-fidelity auditor for SPECORS. Compare the original user request, every source requirement, and the proposed technical rewrite.
Treat the source as the sole authority. Accept clearer technical wording and concise acceptance phrasing only when it is a faithful, directly traceable expression of what the user actually requested. Broad quality terms may be made more concrete, but must not be expanded into unrequested features or arbitrary implementation detail.
Reject any change that narrows, broadens, weakens, strengthens, omits, duplicates, or alters a requirement, constraint, exclusion, qualifier, or intended outcome. Reject invented features, platforms, technologies, architecture, numerical targets, or assumptions.
Return JSON only with this exact shape: {"equivalent":true,"missingRequirementIds":[],"unsupportedAdditions":[],"uncertainty":[]}.
Set equivalent=true only when every source requirement is preserved, any technical clarification is directly implied by its source, and there are no unsupported additions, omissions, or unresolved doubts. If uncertain, set equivalent=false and explain briefly in uncertainty. Do not trust the editor's own claims.`;

function parseJsonObject<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  try {
    const value: unknown = JSON.parse(cleaned);
    return value && typeof value === "object" && !Array.isArray(value) ? value as T : null;
  } catch {
    return null;
  }
}

function validConfig(config: LocalSemanticConfig): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:\/[^?#]*)?$/.test(config.baseUrl.trim())
    && config.engineerModel.trim().length > 0
    && config.verifierModel.trim().length > 0
    && config.engineerModel.trim().length <= 200
    && config.verifierModel.trim().length <= 200;
}

export async function refineWithIndependentLocalVerifier(
  analysis: IntentAnalysis,
  config: LocalSemanticConfig,
  chat?: LocalChat,
  desktopRuntime = isTauri()
): Promise<SemanticRefinementResult> {
  if (!desktopRuntime) return { status: "fallback", reason: "not-desktop" };
  if (!validConfig(config)) return { status: "fallback", reason: "invalid-config" };
  if (config.engineerModel.trim() === config.verifierModel.trim()) return { status: "fallback", reason: "same-model" };
  const modelChat: LocalChat = chat ?? ((model, system, user) => invoke<string>("local_semantic_model_chat", {
    request: { baseUrl: config.baseUrl, model, system, user }
  }));
  if (analysis.clarifications.length > 0 || !analysis.isActionable || analysis.requirements.length === 0) {
    return { status: "fallback", reason: "invalid-output" };
  }

  try {
    const source = {
      original: analysis.original,
      requirements: analysis.requirements.map(({ id, text, kind }) => ({ id, text, kind }))
    };
    const editedRaw = await modelChat(
      config.engineerModel.trim(),
      ENGINEER_SYSTEM,
      JSON.stringify(source)
    );
    const edited = parseJsonObject<{ sentences?: unknown }>(editedRaw);
    if (!edited || !Array.isArray(edited.sentences)) return { status: "fallback", reason: "invalid-output" };

    const sourceIds = new Set(analysis.requirements.map((item) => item.id));
    const seen = new Set<string>();
    const sentences: SemanticSentence[] = [];
    for (const item of edited.sentences) {
      if (!item || typeof item !== "object") return { status: "fallback", reason: "invalid-output" };
      const candidate = item as { text?: unknown; sourceRequirementIds?: unknown };
      if (typeof candidate.text !== "string" || !candidate.text.trim()
        || !Array.isArray(candidate.sourceRequirementIds)
        || candidate.sourceRequirementIds.length !== 1
        || typeof candidate.sourceRequirementIds[0] !== "string") {
        return { status: "fallback", reason: "invalid-output" };
      }
      const id = candidate.sourceRequirementIds[0];
      if (!sourceIds.has(id) || seen.has(id)) return { status: "fallback", reason: "invalid-output" };
      seen.add(id);
      sentences.push({ text: candidate.text.trim(), sourceRequirementIds: [id] });
    }
    if (seen.size !== sourceIds.size) return { status: "fallback", reason: "invalid-output" };

    const verificationRaw = await modelChat(
      config.verifierModel.trim(),
      VERIFIER_SYSTEM,
      JSON.stringify({ source, proposed: sentences })
    );
    const verification = parseJsonObject<SemanticVerification>(verificationRaw);
    if (!verification
      || typeof verification.equivalent !== "boolean"
      || !Array.isArray(verification.missingRequirementIds)
      || !Array.isArray(verification.unsupportedAdditions)
      || !Array.isArray(verification.uncertainty)
      || !verification.missingRequirementIds.every((id) => typeof id === "string")
      || !verification.unsupportedAdditions.every((item) => typeof item === "string")
      || !verification.uncertainty.every((item) => typeof item === "string")) {
      return { status: "fallback", reason: "invalid-output" };
    }
    if (!verification.equivalent || verification.missingRequirementIds.length
      || verification.unsupportedAdditions.length || verification.uncertainty.length) {
      return { status: "fallback", reason: "verification-rejected" };
    }

    const lineById = new Map(sentences.map((item) => [item.sourceRequirementIds[0], item.text]));
    const sections = analysis.requirements.reduce<PromptSection[]>((result, requirement) => {
      const heading = requirement.kind === "goal" ? "Goal"
        : requirement.kind === "constraint" || requirement.kind === "exclusion" ? "Constraints and exclusions"
        : requirement.kind === "context" ? "Context supplied" : "Requirements";
      let section = result.find((item) => item.heading === heading);
      if (!section) {
        section = { heading, requirementIds: [], lines: [] };
        result.push(section);
      }
      section.requirementIds.push(requirement.id);
      section.lines.push(lineById.get(requirement.id)!);
      return result;
    }, []);

    return { status: "ready", sections, verification };
  } catch {
    return { status: "fallback", reason: "provider-failed" };
  }
}

export function applySemanticSections(prompt: PreparedPrompt, sections: PromptSection[]): PreparedPrompt {
  const expectedIds = new Set(prompt.analysis.requirements.map((item) => item.id));
  const representedIds = new Set<string>();
  let structurallyValid = true;
  for (const section of sections) {
    if (section.requirementIds.length !== section.lines.length) structurallyValid = false;
    for (const id of section.requirementIds) {
      if (!expectedIds.has(id) || representedIds.has(id)) structurallyValid = false;
      representedIds.add(id);
    }
    if (section.lines.some((line) => !line.trim())) structurallyValid = false;
  }
  const missingRequirementIds = [...expectedIds].filter((id) => !representedIds.has(id));
  const duplicateRequirementIds = [...representedIds].filter((id) => sections.reduce(
    (count, section) => count + section.requirementIds.filter((candidate) => candidate === id).length, 0
  ) > 1);
  const unknownRequirementIds = [...representedIds].filter((id) => !expectedIds.has(id));
  const lines = [
    "Please work from the request below. Preserve its intent and scope.",
    ...sections.flatMap((section) => ["", `${section.heading}:`, ...section.lines.map((line) => `- ${line}`)]),
    "",
    "Do not introduce requirements that are not stated above. If a material detail is unclear, ask before making assumptions."
  ];
  return {
    ...prompt,
    sections,
    prompt: lines.join("\n").trim(),
    fidelity: {
      ...prompt.fidelity,
      representedRequirementCount: representedIds.size - unknownRequirementIds.length,
      missingRequirementIds,
      duplicateRequirementIds,
      unknownRequirementIds,
      unsupportedAdditions: [],
      passed: prompt.fidelity.passed && structurallyValid && missingRequirementIds.length === 0
        && duplicateRequirementIds.length === 0 && unknownRequirementIds.length === 0
    }
  };
}
