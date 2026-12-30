import type { IntentAnalysis } from "./engine";

export type ProcessingMode = "local" | "cloud";

export interface CloudConsent {
  providerId: string;
  disclosureVersion: string;
  acceptedAt: string;
}

export interface RefinementRequest {
  analysis: IntentAnalysis;
  cloudConsent?: CloudConsent;
}

export interface RefinedSentence {
  text: string;
  sourceRequirementIds: string[];
}

export interface RefinementOutput {
  sentences: RefinedSentence[];
}

export interface RefinementProvider {
  readonly id: string;
  readonly mode: ProcessingMode;
  refine(request: RefinementRequest): Promise<RefinementOutput>;
}

export type RefinementResult =
  | { status: "ready"; sentences: RefinedSentence[]; providerId: string }
  | {
      status: "blocked";
      reason:
        | "request-needs-clarification"
        | "cloud-consent-required"
        | "cloud-consent-provider-mismatch"
        | "provider-failed"
        | "invalid-output"
        | "invalid-provenance"
        | "missing-requirement";
      providerId: string;
    };

/**
 * Runs a provider behind a strict provenance boundary.
 *
 * This initial gate intentionally permits source-faithful rearrangement only:
 * each output sentence must exactly match one source requirement and cite that
 * requirement's ID. Semantic paraphrasing is not accepted until a separate,
 * independently tested semantic verifier exists.
 */
export async function runRefinement(
  analysis: IntentAnalysis,
  provider: RefinementProvider,
  cloudConsent?: CloudConsent
): Promise<RefinementResult> {
  if (!analysis.isActionable || analysis.requirements.length === 0) {
    return { status: "blocked", reason: "request-needs-clarification", providerId: provider.id };
  }

  if (provider.mode === "cloud") {
    if (!cloudConsent || !cloudConsent.disclosureVersion.trim() || !cloudConsent.acceptedAt.trim()) {
      return { status: "blocked", reason: "cloud-consent-required", providerId: provider.id };
    }
    if (cloudConsent.providerId !== provider.id) {
      return { status: "blocked", reason: "cloud-consent-provider-mismatch", providerId: provider.id };
    }
  }

  let output: RefinementOutput;
  try {
    output = await provider.refine({ analysis, ...(provider.mode === "cloud" ? { cloudConsent } : {}) });
  } catch {
    return { status: "blocked", reason: "provider-failed", providerId: provider.id };
  }

  if (!output || !Array.isArray(output.sentences)) {
    return { status: "blocked", reason: "invalid-output", providerId: provider.id };
  }

  const sourceById = new Map(analysis.requirements.map((item) => [item.id, item.text]));
  const represented = new Set<string>();

  for (const sentence of output.sentences) {
    if (
      !sentence ||
      typeof sentence.text !== "string" ||
      !Array.isArray(sentence.sourceRequirementIds) ||
      !sentence.sourceRequirementIds.every((id) => typeof id === "string")
    ) {
      return { status: "blocked", reason: "invalid-output", providerId: provider.id };
    }

    if (sentence.sourceRequirementIds.length !== 1) {
      return { status: "blocked", reason: "invalid-provenance", providerId: provider.id };
    }

    const [sourceId] = sentence.sourceRequirementIds;
    const sourceText = sourceById.get(sourceId);
    if (!sourceText || represented.has(sourceId) || sentence.text !== sourceText) {
      return { status: "blocked", reason: "invalid-provenance", providerId: provider.id };
    }
    represented.add(sourceId);
  }

  if (represented.size !== analysis.requirements.length) {
    return { status: "blocked", reason: "missing-requirement", providerId: provider.id };
  }

  return { status: "ready", sentences: output.sentences, providerId: provider.id };
}
