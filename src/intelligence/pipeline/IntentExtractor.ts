/**
 * IntentExtractor — Extract requirements, constraints, exclusions, context, and traceable source spans
 * from normalized input per SPECORS VISION.md non-negotiable rules:
 *   - Preserve every meaningful requirement, constraint, and exclusion
 *   - Never silently expand scope or invent requirements
 *   - Maintain source-to-output traceability
 *
 * Source: PRODUCT_SPEC.md - intent processing requirements
 * Source: VISION.md - preserve intent, do not invent scope, clarify ambiguity
 */

import type { NormalizedInput, NormalizedSentence, TextSpan } from '../types/input';
import type { Requirement, Constraint, Exclusion, ContextItem, Ambiguity, IntentAnalysis } from '../types/intent';

// Category inference from sentence content patterns
const CATEGORY_PATTERNS = {
  functional: /(build|create|implement|add|remove|toggle|handle|manage|use)\s+(a|an|the)?\s+\w+/i,
  technical: /(typescript|javascript|react|node|express|api|database|auth|permission)/i,
  quality: /(test|performance|security|reliable|robust|maintainable|readable)/i,
  interface: /(ui|api|contract|interface|component|view)/i,
};

// Priority inference from modal verbs and context
const PRIORITY_PATTERNS = {
  must: /(must|required|essential|critical|need to|have to)/i,
  should: /(should|recommended|suggest|could|optional)/i,
  nice: /(nice to have|fun|optional extra|if possible)/i,
};

/**
 * Classify a normalized sentence into a type category and extract relevant source spans
 */
function classifySentence(sentence: NormalizedSentence): { type: string; confidence: number; sourceSpans: TextSpan[] } {
  const text = sentence.text.toLowerCase();
  const originalSpan = sentence.originalSpan;

  // Determine type based on content patterns
  let type: 'functional' | 'technical' | 'quality' | 'interface' = 'functional';
  let confidence = 0.5;

  for (const [category, pattern] of Object.entries(CATEGORY_PATTERNS)) {
    if (pattern.test(text)) {
      type = category as 'functional' | 'technical' | 'quality' | 'interface';
      confidence = 0.8;
      break;
    }
  }

  // If no pattern matched, default to functional with lower confidence
  if (confidence < 0.5) {
    type = 'functional';
    confidence = 0.3;
  }

  return {
    type,
    confidence,
    sourceSpans: [originalSpan],
  };
}

/**
 * Extract priority from sentence text
 */
function extractPriority(text: string): 'must' | 'should' | 'nice' {
  for (const [priority, pattern] of Object.entries(PRIORITY_PATTERNS)) {
    if ((pattern as RegExp).test(text)) {
      return priority as 'must' | 'should' | 'nice';
    }
  }
  return 'should'; // default
}

/**
 * Extract or generate a UUID for identification
 */
function extractOrGenerateId(text: string, _fallbackBase: string): string {
  // Try to find existing UUID in text
  const uuidMatch = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (uuidMatch) {
    return uuidMatch[0];
  }
  // Generate deterministic ID from text hash
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
  }
  const id = Math.abs(hash).toString(16).padStart(8, '0');
  return `${id}-${Math.abs(hash >> 16).toString(16).padStart(4, '0')}-${Math.abs(hash >> 8).toString(16).padStart(4, '16')}-${Math.abs(hash >> 24).toString(16).padStart(2, '16')}-${Math.abs(hash).toString(16).padStart(12, '16')}`;
}

/**
 * Check if punctuation at position is terminal (not part of abbreviation)
 */
function isTerminalPunctuation(text: string, pos: number): boolean {
  // If followed by a digit, it's likely not terminal (e.g., "version 2.")
  const nextChar = text[pos + 1];
  if (nextChar && /\d/.test(nextChar)) {
    return false;
  }

  // Check for common abbreviations followed by period
  const before = text.slice(Math.max(0, pos - 3)).toLowerCase();
  const abbreviationPatterns = ['mr', 'mrs', 'dr', 'prof', 'vs', 'etc'];
  if (abbreviationPatterns.some(p => before.endsWith(p + '.'))) {
    return false;
  }

  return true;
}

/**
 * IntentExtractor — Extract structured intent from normalized input with full traceability
 */
export class IntentExtractor {
  /**
   * Extract intent from normalized input
   */
  async extract(input: NormalizedInput): Promise<IntentAnalysis> {
    // Segment normalized text into sentences
    const sentences = this.segmentSentences(input.normalizedText);

    // Classify each sentence and extract requirements/constraints/exclusions/context
    const requirements: Requirement[] = [];
    const constraints: Constraint[] = [];
    const exclusions: Exclusion[] = [];
    const context: ContextItem[] = [];
    const ambiguities: Ambiguity[] = [];

    sentences.forEach((sentence, index) => {
      const { type, sourceSpans } = classifySentence(sentence);

      // Generate a deterministic ID for this sentence
      const sentenceId = extractOrGenerateId(sentence.text, `${index}`);

      // Extract requirement if type matches functional or technical
      if (type === 'functional' || type === 'technical') {
        const priority = extractPriority(sentence.text);
        requirements.push({
          id: `${sentenceId}-req`,
          description: sentence.text,
          sourceSpans,
          category: type,
          priority,
          explicit: sentence.type === 'requirement',
        });
      }

      // Extract constraint if contains constraint-related keywords
      if (this.containsConstraintKeywords(sentence.text)) {
        const constraintType = this.classifyConstraintType(sentence.text);
        constraints.push({
          id: `${sentenceId}-con`,
          description: sentence.text,
          sourceSpans,
          type: constraintType,
          explicit: sentence.type === 'constraint',
        });
      }

      // Extract exclusion if contains exclusion-related keywords
      if (this.containsExclusionKeywords(sentence.text)) {
        const exclusionType = this.classifyExclusionType(sentence.text);
        exclusions.push({
          id: `${sentenceId}-exc`,
          description: sentence.text,
          sourceSpans,
          type: exclusionType,
          explicit: sentence.type === 'exclusion',
        });
      }

      // Extract context if type is 'context'
      if (type === 'context') {
        context.push({
          id: `${sentenceId}-ctx`,
          description: sentence.text,
          sourceSpans,
          type: 'existing-code' as const,
        });
      }

      // Detect ambiguities
      const detectedAmbiguities = this.detectAmbiguity(sentence, index);
      ambiguities.push(...detectedAmbiguities);
    });

    // Calculate overall confidence
    const totalSentences = sentences.length;
    const extractedSentences = requirements.length + constraints.length + exclusions.length + context.length;
    const confidence = totalSentences > 0 ? Math.round((extractedSentences / totalSentences) * 100) / 100 : 0;

    return {
      inputId: input.captureId,
      requirements,
      constraints,
      exclusions,
      context,
      ambiguities,
      confidence,
      extractedAt: Date.now(),
    };
  }

  /**
   * Segment normalized text into sentences using terminal punctuation detection
   */
  private segmentSentences(normalizedText: string): NormalizedSentence[] {
    const sentences: NormalizedSentence[] = [];
    const text = normalizedText.trim();

    if (text.length === 0) {
      return sentences;
    }

    // Simple sentence segmentation based on terminal punctuation
    const regex = /[.!?](?:\s|$)/g;
    const matches = text.match(regex);

    if (!matches) {
      // No terminal punctuation, treat entire text as one sentence
      sentences.push({
        index: 0,
        text,
        originalSpan: { start: 0, end: text.length },
        type: 'context' as const,
      });
      return sentences;
    }

    let lastEnd = 0;
    let matchIdx = 0;

    while (matchIdx < text.length) {
      const char = text[matchIdx];

      // Check for terminal punctuation
      if (char === '.' || char === '?' || char === '!') {
        // Check if this is terminal punctuation
        if (isTerminalPunctuation(text, matchIdx)) {
          const endPos = matchIdx + 1;
          let sentenceText = text.slice(lastEnd, endPos).trim();

          // Remove trailing punctuation for clean text
          sentenceText = sentenceText.replace(/[.!?]$/, '').trim();

          if (sentenceText.length > 0) {
            sentences.push({
              index: sentences.length,
              text: sentenceText,
              originalSpan: { start: lastEnd, end: endPos },
              type: 'context' as const,
            });
          }
          lastEnd = endPos;
        }
      }
      matchIdx++;
    }

    // Add remaining text as last sentence
    if (lastEnd < text.length) {
      const remainingText = text.slice(lastEnd).trim();
      if (remainingText.length > 0) {
        sentences.push({
          index: sentences.length,
          text: remainingText,
          originalSpan: { start: lastEnd, end: text.length },
          type: 'context' as const,
        });
      }
    }

    return sentences;
  }

  /**
   * Check if text contains constraint-related keywords
   */
  private containsConstraintKeywords(text: string): boolean {
    const lower = text.toLowerCase();
    const constraintKeywords = [
      'constraint', 'limit', 'boundary', 'bounded', 'restrict', 'restriction',
      'maximum', 'minimum', 'cap', 'threshold', 'performance', 'security',
      'dependency', 'api', 'architecture', 'technology',
    ];
    return constraintKeywords.some(kw => lower.includes(kw));
  }

  /**
   * Classify constraint type from text
   */
  private classifyConstraintType(text: string): 'technology' | 'architecture' | 'performance' | 'security' | 'dependency' | 'api' {
    const lower = text.toLowerCase();

    if (/(typescript|javascript|python|rust|go)/.test(lower)) return 'technology';
    if (/(microservice|service layer|repository|pattern|design)/.test(lower)) return 'architecture';
    if (/(performance|speed|latency|throughput|optimiz|load time)/.test(lower)) return 'performance';
    if (/(security|auth|authorization|encryption|vulnerab)/.test(lower)) return 'security';
    if (/(dependency|package|npm|migration|upgrade)/.test(lower)) return 'dependency';
    if (/(api|endpoint|route|controller)/.test(lower)) return 'api';
    // Default: still return a valid union type, caller should handle with type guard
    return 'dependency';
  }

  /**
   * Check if text contains exclusion-related keywords
   */
  private containsExclusionKeywords(text: string): boolean {
    const lower = text.toLowerCase();
    const exclusionKeywords = [
      'exclude', 'excluding', 'without', 'avoid', 'refrain', 'do not use',
      'no', 'never', 'prohibited', 'forbidden', 'ban', 'restriction',
      'extern', 'external', 'library', 'package', 'framework',
    ];
    return exclusionKeywords.some(kw => lower.includes(kw));
  }

  /**
   * Classify exclusion type from text
   */
  private classifyExclusionType(text: string): 'technology' | 'feature' | 'pattern' | 'approach' | 'dependency' | 'other' {
    const lower = text.toLowerCase();

    if ((/(typescript|javascript|react|node|express)/i).test(lower)) return 'technology';
    if ((/(redux|zustand|jotai|recoil|context api)/i).test(lower)) return 'feature';
    if ((/(pattern|approach|methodology|architecture)/i).test(lower)) return 'pattern';
    if ((/(technique|strategy|algorithm|solution)/i).test(lower)) return 'approach';
    if ((/(dependency|package|library)/i).test(lower)) return 'dependency';
    return 'other';
  }

  /**
   * Detect ambiguities in a sentence per VISION.md: "Clarify consequential ambiguity. Ask before making an assumption."
   */
  private detectAmbiguity(sentence: NormalizedSentence, index: number): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];
    const text = sentence.text.toLowerCase();

    // Check for scope ambiguity: vague terms that could expand scope
    if (/ (nice to have|optional extra|if possible|maybe|perhaps)/.test(text) ||
        / (could possibly|might be|we could|we might)/.test(text)) {
      ambiguities.push({
        id: `amb-${index}-scope`,
        description: `Scope ambiguity in sentence ${index + 1}: "${sentence.text}"`,
        sourceSpans: [sentence.originalSpan],
        type: 'scope' as const,
        severity: 'consequential' as const,
        candidates: [
          {
            id: `amb-${index}-candidate1`,
            description: 'Include the feature as optional',
            implication: 'Feature may be included but not prioritized',
            confidence: 0.6,
          },
          {
            id: `amb-${index}-candidate2`,
            description: 'Exclude the feature entirely',
            implication: 'Feature is explicitly out of scope',
            confidence: 0.6,
          },
        ],
        clarificationQuestion: `Does the "${sentence.text}" requirement need to be included, excluded, or postponed?`,
      });
    }

    // Check for technology ambiguity: unspecified technologies
    if (!/(typescript|react|node|express|python|rust|go)/.test(text) ||
        / (use.*tech|use.*framework|use.*library|with.*tech)/.test(text)) {
      ambiguities.push({
        id: `amb-${index}-tech`,
        description: `Technology ambiguity in sentence ${index + 1}: "${sentence.text}"`,
        sourceSpans: [sentence.originalSpan],
        type: 'technology' as const,
        severity: 'minor' as const,
        candidates: [
          {
            id: `amb-${index}-candidate1`,
            description: 'Use TypeScript + React',
            implication: 'Modern web stack, good community support',
            confidence: 0.7,
          },
        ],
        clarificationQuestion: `Which technology stack should be used for: "${sentence.text}"?`,
      });
    }

    // Check for behavior ambiguity: unspecified behavior for edge cases
    if (/ (handle|manage|process).*(error|edge case|empty|null)/.test(text) ||
        / (what happens|on error|when empty)/i.test(text)) {
      ambiguities.push({
        id: `amb-${index}-behavior`,
        description: `Behavior ambiguity in sentence ${index + 1}: "${sentence.text}"`,
        sourceSpans: [sentence.originalSpan],
        type: 'behavior' as const,
        severity: 'consequential' as const,
        candidates: [
          {
            id: `amb-${index}-candidate1`,
            description: 'Graceful error handling',
            implication: 'User-friendly error messages and fallbacks',
            confidence: 0.8,
          },
        ],
        clarificationQuestion: `How should the system handle errors/edge cases for: "${sentence.text}"?`,
      });
    }

    return ambiguities;
  }

  /**
   * Resolve ambiguities with user-provided answers
   */
  resolveAmbiguities(analysis: IntentAnalysis, answers: Map<string, string>): AmbiguityResolution[] {
    const resolutions: AmbiguityResolution[] = [];

    analysis.ambiguities.forEach((ambiguity) => {
      const answer = answers.get(ambiguity.id);
      if (answer) {
        resolutions.push({
          ambiguityId: ambiguity.id,
          resolved: true,
          chosenCandidateId: answer === 'candidate1' ? ambiguity.candidates[0]?.id : undefined,
          clarificationAnswer: answer,
        });
      } else {
        resolutions.push({
          ambiguityId: ambiguity.id,
          resolved: false,
          clarificationAnswer: answer,
        });
      }
    });

    return resolutions;
  }
}

/**
 * AmbiguityResolution — Represents a resolved ambiguity with user's clarification answer
 */
export interface AmbiguityResolution {
  ambiguityId: string;
  resolved: boolean;
  chosenCandidateId?: string;
  clarificationAnswer?: string;
}