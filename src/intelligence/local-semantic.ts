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

const ENGINEER_SYSTEM = `You are SPECORS, a conservative software-request editor. Improve clarity and technical expression without changing the user's intention.
Rules:
- Never add, infer, assume, or recommend requirements, features, technologies, architecture, acceptance criteria, constraints, or implementation choices.
- Preserve every source requirement, including exclusions, constraints, context, and qualifiers.
- You may split or combine wording only when meaning and provenance remain exact.
- Return JSON only: {"sentences":[{"text":"...","sourceRequirementIds":["R1"]}]}.
- Every source requirement ID must be represented exactly once. Each sentence must cite exactly one source ID. Do not emit markdown fences or commentary.`;

const VERIFIER_SYSTEM = `You are an independent semantic-fidelity auditor for SPECORS. Compare the original user request, each source requirement, and a proposed rewrite.
Treat the source as the sole authority. Reject any change that narrows, broadens, weakens, strengthens, omits, duplicates, or alters a requirement, constraint, exclusion, qualifier, or intended outcome. Reject invented implementation details or assumptions.
Return JSON only with this exact shape: {"equivalent":true,"missingRequirementIds":[],"unsupportedAdditions":[],"uncertainty":[]}.
Set equivalent=true only when every source requirement is preserved with semantically equivalent meaning and there are no unsupported additions, omissions, or unresolved doubts. If uncertain, set equivalent=false and explain briefly in uncertainty. Do not trust the editor's own claims.`;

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
      representedRequirementCount: sections.reduce((count, section) => count + section.requirementIds.length, 0),
      passed: prompt.fidelity.passed && sections.reduce((count, section) => count + section.requirementIds.length, 0) === prompt.analysis.requirements.length
    }
  };
}
