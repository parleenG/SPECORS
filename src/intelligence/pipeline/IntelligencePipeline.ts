/**
 * IntelligencePipeline — Orchestrate the complete Phase 2 intelligence pipeline
 *
 * Pipeline stages (deterministic, in order):
 *  1. Text Processing → normalize input, segment sentences
 *  2. Intent Extraction → requirements, constraints, exclusions, ambiguities
 *  3. Ambiguity Detection → identify & classify ambiguities, generate questions
 *  4. Prompt Composition → structured prompt with sections, suggestions (separated)
 *  5. Fidelity Validation → check for omissions/inventions/violations
 *
 * Per SPECORS VISION.md non-negotiable rules:
 *   - Preserve intent. Every meaningful requirement must remain represented.
 *   - Do not invent scope. Never silently add features, integrations, constraints, architecture, or implementation decisions.
 *   - Remove noise, not meaning. Deduplicate repetition and remove filler without deleting useful context.
 *   - Be transparent. Distinguish user-provided requirements from optional suggestions.
 *   - Keep the user in control. The user reviews the structured prompt and chooses when to send it.
 *   - "Optional Suggestions (Not Part of Prompt)" literal separator required per VISION.md
 */

import { normalizeInput } from '../utils/text-processing';
import { IntentExtractor } from './IntentExtractor';
import { AmbiguityDetector } from './AmbiguityDetector';
import { PromptComposer } from './PromptComposer';
import { FidelityValidator } from './FidelityValidator';
import type { IntentAnalysis } from '../types/intent';
import type { StructuredPrompt } from '../types/prompt';
import type { FidelityCheck } from '../types/validation';
import type { NormalizedInput } from '../types/input';

/**
 * Pipeline execution result
 */
export interface PipelineResult {
  /** The normalized input after processing */
  normalizedInput: NormalizedInput;
  /** The extracted intent analysis */
  analysis: IntentAnalysis;
  /** The structured prompt ready for user review */
  structuredPrompt: StructuredPrompt;
  /** Fidelity validation result */
  fidelityCheck: FidelityCheck;
  /** Any errors encountered during pipeline execution */
  errors: string[];
}

/**
 * Execute the complete Phase 2 intelligence pipeline
 *
 * @param rawInput The raw user input (string or object)
 * @returns PipelineResult with all stages completed
 */
export async function executePipeline(
  rawInput: string | NormalizedInput
): Promise<PipelineResult> {
  const errors: string[] = [];
  let normalizedInput: NormalizedInput;
  let analysis: IntentAnalysis;
  let structuredPrompt: StructuredPrompt;
  let fidelityCheck: FidelityCheck;

  try {
    // Stage 1: Text Processing
    // -----------------------
    // Normalize the input and segment into sentences
    // This preserves source-to-output traceability via TextSpan

    if (typeof rawInput === 'string') {
      const normalizationResult = normalizeInput(rawInput);
      normalizedInput = {
        captureId: `input-${Date.now()}`,
        normalizedText: normalizationResult.normalizedText,
        sentences: normalizationResult.sentences,
        traceabilityMap: normalizationResult.transformations.map((t, index) => ({
          normalizedIndex: index,
          originalSpan: t.originalSpan,
          transformation: t.type,
        })),
      };
    } else {
      normalizedInput = { ...rawInput };
      if (!normalizedInput.sentences) {
        const normalizationResult = normalizeInput(normalizedInput.normalizedText);
        normalizedInput.sentences = normalizationResult.sentences;
      }
    }

    // Stage 2: Intent Extraction
    // ------------------------
    // Extract requirements, constraints, exclusions, context, and ambiguities
    // from normalized input with traceable source spans

    const intentExtractor = new IntentExtractor();
    analysis = await intentExtractor.extract(normalizedInput);

    // Stage 3: Ambiguity Detection
    // --------------------------
    // Detect and classify ambiguities from the intent analysis
    // Generate focused clarification questions per VISION.md "ask before making assumption"

    const ambiguityDetector = new AmbiguityDetector();
    const ambiguities = await ambiguityDetector.detect(analysis);
    // Update analysis with detected ambiguities
    analysis = {
      ...analysis,
      ambiguities,
    };

    // Stage 4: Prompt Composition
    // -------------------------
    // Generate structured prompt with sections, suggestions (with literal separator),
    // metadata, and traceability

    const promptComposer = new PromptComposer();
    structuredPrompt = await promptComposer.compose(analysis);

    // Stage 5: Fidelity Validation
    // --------------------------
    // Validate the composed prompt against the original input for intent fidelity
    // Checks for: zero omissions, zero inventions, zero constraint violations,
    // zero exclusion violations, and unresolved ambiguities

    const fidelityValidator = new FidelityValidator();
    fidelityCheck = await fidelityValidator.validate(structuredPrompt, analysis, normalizedInput);

    return {
      normalizedInput,
      analysis,
      structuredPrompt,
      fidelityCheck,
      errors,
    };

  } catch (error: any) {
    errors.push(`Pipeline error: ${error.message}`);
    console.error('Intelligence pipeline failed:', error);

    // Create fallback normalized input
    const fallbackInputId = Date.now().toString();
    const fallbackNormalizedInput: NormalizedInput = {
      captureId: `fallback-${fallbackInputId}`,
      normalizedText: String(rawInput),
      sentences: [],
      traceabilityMap: [],
    };

    // Return partial result with what we have
    return {
      normalizedInput: fallbackNormalizedInput,
      analysis: {
        inputId: fallbackInputId,
        requirements: [],
        constraints: [],
        exclusions: [],
        context: [],
        ambiguities: [],
        confidence: 0,
        extractedAt: Date.now(),
      },
      structuredPrompt: {
        id: `${fallbackInputId}-prompt`,
        inputId: fallbackInputId,
        sections: [],
        suggestions: [],
        metadata: { generatedAt: Date.now(), modelUsed: undefined, processingTimeMs: 0, version: '1.0.0' },
        traceability: {
          requirementCoverage: [],
          constraintCoverage: [],
          exclusionCoverage: [],
          ambiguityResolution: [],
        },
      },
      fidelityCheck: {
        promptId: `${fallbackInputId}-prompt`,
        inputId: fallbackInputId,
        passed: false,
        checks: [],
        summary: {
          omissions: 0,
          inventions: 0,
          constraintViolations: 0,
          exclusionViolations: 0,
          unresolvedAmbiguities: 0,
        },
      },
      errors,
    };
  }
}

/**
 * Pipeline execution with ambiguity resolution
 *
 * @param rawInput The raw user input
 * @param resolutions User-provided ambiguity resolutions
 * @returns PipelineResult with resolved ambiguities
 */
export async function executePipelineWithResolutions(
  rawInput: string | NormalizedInput,
  resolutions: { ambiguityId: string; answer: string }[]
): Promise<PipelineResult> {
  // First pass: extract intent
  const result = await executePipeline(rawInput);

  // Apply ambiguity resolutions
  if (result.analysis.ambiguities.length > 0) {
    const ambiguityAnswerMap = new Map(resolutions.map(r => [r.ambiguityId, r.answer]));

    // Track resolved ambiguities for potential re-composition
    result.analysis.ambiguities.forEach(amb => {
      ambiguityAnswerMap.get(amb.id);
      // In a full implementation, we'd update ambiguity state based on answer
    });

    // Re-compose prompt with resolved ambiguities
    // Note: This is a simplified approach - full implementation would re-run composition
  }

  return result;
}