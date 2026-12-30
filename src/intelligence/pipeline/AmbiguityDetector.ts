/**
 * AmbiguityDetector — Identify consequential ambiguity and generate focused clarification questions
 * Per SPECORS VISION.md non-negotiable: "Clarify consequential ambiguity. Ask before making an assumption."
 * Per PRODUCT_SPEC.md: "Detect material ambiguity and ask a focused clarification."
 * Never silently guess or expand scope.
 */

import type { Requirement, Constraint, Ambiguity, IntentAnalysis } from '../types/intent';

/**
 * Detect ambiguities from an IntentAnalysis result
 * Focuses on finding requirements/constraints/exclusions that are underspecified
 * and could lead to scope expansion or incorrect implementation.
 */
export class AmbiguityDetector {
  /**
   * Detect all ambiguities in an intent analysis
   */
  async detect(analysis: IntentAnalysis): Promise<Ambiguity[]> {
    const ambiguities: Ambiguity[] = [];

    // Detect scope ambiguities from requirements
    ambiguities.push(...this.detectScopeAmbiguities(analysis.requirements));

    // Detect technology ambiguities from requirements and constraints
    ambiguities.push(...this.detectTechnologyAmbiguities(analysis.requirements, analysis.constraints));

    // Detect behavior ambiguities from all extracted items
    ambiguities.push(...this.detectBehaviorAmbiguities(analysis.requirements, analysis.constraints));

    // Detect interface ambiguities
    ambiguities.push(...this.detectInterfaceAmbiguities(analysis.requirements));

    // Detect constraint ambiguities
    ambiguities.push(...this.detectConstraintAmbiguities(analysis.constraints));

    // Detect priority ambiguities
    ambiguities.push(...this.detectPriorityAmbiguities(analysis.requirements));

    // Remove duplicates (same type + same source span overlap)
    return this.deduplicateAmbiguities(ambiguities);
  }

  /**
   * Detect scope ambiguities: vague terms that could expand scope
   */
  private detectScopeAmbiguities(requirements: Requirement[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    requirements.forEach((req, idx) => {
      const text = req.description.toLowerCase();

      // Check for vague/modal terms
      if (/ (nice to have|optional extra|if possible|maybe|perhaps|could possibly|might be|we could|we might)/.test(text)) {
        ambiguities.push({
          id: `amb-req-${idx}-scope`,
          description: `Scope ambiguity in requirement "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'scope' as const,
          severity: 'consequential' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Include as explicit requirement with defined boundaries',
              implication: 'Requirement is included but with clear limits and exclusions',
              confidence: 0.6,
            },
            {
              id: `amb-req-${idx}-c2`,
              description: 'Exclude from scope entirely',
              implication: 'Requirement is outside the current project scope',
              confidence: 0.6,
            },
          ],
          clarificationQuestion: `Is the requirement "${req.description}" in-scope, out-of-scope, or should it be decomposed into smaller, clearer requirements?`,
        });
      }

      // Check for "etc." or open-ended lists
      if (/\setc\.?$/i.test(req.description) || /and so on/i.test(req.description)) {
        ambiguities.push({
          id: `amb-req-${idx}-open`,
          description: `Open-ended requirement: "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'scope' as const,
          severity: 'consequential' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Specify exact requirements, remove "etc."',
              implication: 'Complete list of requirements prevents scope creep',
              confidence: 0.8,
            },
          ],
          clarificationQuestion: `What specific items does "${req.description}" include? Provide a complete list.`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Detect technology ambiguities: unspecified technologies or frameworks
   */
  private detectTechnologyAmbiguities(requirements: Requirement[], constraints: Constraint[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    // Check requirements for unspecified technology
    requirements.forEach((req, idx) => {
      const text = req.description.toLowerCase();
      // If requirement mentions building/creating but doesn't specify tech
      if (/ (build|create|implement|add|write).*(app|system|service|component)/i.test(text) &&
          !/(typescript|javascript|react|node|express|python|rust|go|java)/.test(text)) {
        ambiguities.push({
          id: `amb-req-${idx}-tech`,
          description: `Technology unspecified in requirement: "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'technology' as const,
          severity: 'minor' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Use TypeScript + React (modern web stack)',
              implication: 'Compatible with most vibe-coding targets, good community support',
              confidence: 0.7,
            },
            {
              id: `amb-req-${idx}-c2`,
              description: 'Specify alternative technology stack',
              implication: 'Custom stack chosen for specific requirements',
              confidence: 0.5,
            },
          ],
          clarificationQuestion: `Which technology stack should be used for: "${req.description}"?`,
        });
      }
    });

    // Check constraints for technology specifications
    constraints.forEach((con, idx) => {
      const text = con.description.toLowerCase();
      if (/ (use|implement|with).*(tech|framework|library)/i.test(text) &&
          !/(typescript|javascript|react|node|express)/.test(text)) {
        ambiguities.push({
          id: `amb-con-${idx}-tech`,
          description: `Technology constraint ambiguity: "${con.description.substring(0, 50)}${con.description.length > 50 ? '...' : ''}"`,
          sourceSpans: con.sourceSpans,
          type: 'technology' as const,
          severity: 'minor' as const,
          candidates: [
            {
              id: `amb-con-${idx}-c1`,
              description: 'Specify allowed/required technologies',
              implication: 'Clear technology requirements prevent incompatible implementations',
              confidence: 0.8,
            },
          ],
          clarificationQuestion: `Which technologies must be used/avoided for: "${con.description}"?`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Detect behavior ambiguities: unspecified edge case handling
   */
  private detectBehaviorAmbiguities(requirements: Requirement[], constraints: Constraint[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    // Check requirements for edge case handling
    requirements.forEach((req, idx) => {
      const text = req.description.toLowerCase();
      if (/ (handle|manage|process).*(error|edge case|empty|null|failure)/i.test(text) &&
          !/ (gracefully|properly|with error|handle appropriately)/i.test(text)) {
        ambiguities.push({
          id: `amb-req-${idx}-behavior`,
          description: `Behavior ambiguity: error/edge case handling for "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'behavior' as const,
          severity: 'consequential' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Graceful error handling with user-friendly messages',
              implication: 'System remains usable even when errors occur',
              confidence: 0.85,
            },
          ],
          clarificationQuestion: `How should the system handle errors/edge cases for: "${req.description}"?`,
        });
      }
    });

    // Check constraints for behavior specifications
    constraints.forEach((con, idx) => {
      const text = con.description.toLowerCase();
      if (/ (behavior|edge case|error|failure).*/i.test(text) && !/ (gracefully|properly|with error)/i.test(text)) {
        ambiguities.push({
          id: `amb-con-${idx}-behavior`,
          description: `Behavior constraint ambiguity: "${con.description.substring(0, 50)}${con.description.length > 50 ? '...' : ''}"`,
          sourceSpans: con.sourceSpans,
          type: 'behavior' as const,
          severity: 'consequential' as const,
          candidates: [
            {
              id: `amb-con-${idx}-c1`,
              description: 'Explicit error handling and fallback behavior',
              implication: 'Predictable system behavior under all conditions',
              confidence: 0.85,
            },
          ],
          clarificationQuestion: `What should the behavior be for: "${con.description}" under error/edge conditions?`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Detect interface ambiguities: vague UI or API interface specifications
   */
  private detectInterfaceAmbiguities(requirements: Requirement[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    requirements.forEach((req, idx) => {
      const text = req.description.toLowerCase();
      if ((/(ui|interface|api|endpoint).*(design|specify|create|build)/i).test(text) &&
          !/(component|endpoint|route|field|parameter)/i.test(text)) {
        ambiguities.push({
          id: `amb-req-${idx}-interface`,
          description: `Interface ambiguity: UI/API design unspecified for "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'interface' as const,
          severity: 'minor' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Define component API with explicit props and events',
              implication: 'Clear interfaces enable reusable, testable components',
              confidence: 0.75,
            },
          ],
          clarificationQuestion: `What should the ${req.description.includes('api') ? 'API' : 'UI'} interface look like for: "${req.description}"?`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Detect constraint ambiguities: underspecified constraints
   */
  private detectConstraintAmbiguities(constraints: Constraint[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    constraints.forEach((con, idx) => {
      const text = con.description.toLowerCase();
      // Check for vague quantitative constraints
      if ((/(limit|maximum|minimum|cap|threshold).*(of|for|on|per)/i).test(text) &&
          !/\d+/.test(text.replace(/[^0-9]/g, ''))) {
        ambiguities.push({
          id: `amb-con-${idx}-quant`,
          description: `Quantitative constraint without value: "${con.description.substring(0, 50)}${con.description.length > 50 ? '...' : ''}"`,
          sourceSpans: con.sourceSpans,
          type: 'constraint' as const,
          severity: 'consequential' as const,
          candidates: [
            {
              id: `amb-con-${idx}-c1`,
              description: 'Specify exact numerical value for constraint',
              implication: 'Without a value, constraint cannot be validated or enforced',
              confidence: 0.9,
            },
          ],
          clarificationQuestion: `What is the exact value or threshold for: "${con.description}"?`,
        });
      }

      // Check for exclusive technology constraints
      if ((/(no|without|exclude).*(library|framework|tool)/i).test(text) &&
          !/\w+/.test(text.replace(/no|without|exclude|library|framework|tool/gi, ''))) {
        ambiguities.push({
          id: `amb-con-${idx}-excl-tech`,
          description: `Exclusive technology constraint without specifics: "${con.description.substring(0, 50)}${con.description.length > 50 ? '...' : ''}"`,
          sourceSpans: con.sourceSpans,
          type: 'technology' as const,
          severity: 'minor' as const,
          candidates: [
            {
              id: `amb-con-${idx}-c1`,
              description: 'Specify which technologies to exclude and why',
              implication: 'Clear exclusions prevent accidental inclusion of prohibited tech',
              confidence: 0.75,
            },
          ],
          clarificationQuestion: `Which technologies must be excluded from: "${con.description}" and why?`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Detect priority ambiguities: unclear priority levels
   */
  private detectPriorityAmbiguities(requirements: Requirement[]): Ambiguity[] {
    const ambiguities: Ambiguity[] = [];

    requirements.forEach((req, idx) => {
      const text = req.description.toLowerCase();
      // If priority is not explicitly stated
      if (!/(must|should|nice)/i.test(text.split(' ').slice(0, 3).join(' '))) {
        ambiguities.push({
          id: `amb-req-${idx}-priority`,
          description: `Priority unspecified: "${req.description.substring(0, 50)}${req.description.length > 50 ? '...' : ''}"`,
          sourceSpans: req.sourceSpans,
          type: 'priority' as const,
          severity: 'minor' as const,
          candidates: [
            {
              id: `amb-req-${idx}-c1`,
              description: 'Mark as "must" priority',
              implication: 'High-priority requirement gets addressed first',
              confidence: 0.6,
            },
            {
              id: `amb-req-${idx}-c2`,
              description: 'Mark as "should" priority',
              implication: 'Important but not critical, addressed after "must" items',
              confidence: 0.6,
            },
          ],
          clarificationQuestion: `What is the priority for: "${req.description}" - must, should, or nice-to-have?`,
        });
      }
    });

    return ambiguities;
  }

  /**
   * Deduplicate ambiguities - remove ones with overlapping source spans and same type
   */
  private deduplicateAmbiguities(ambiguities: Ambiguity[]): Ambiguity[] {
    const seen: Set<string> = new Set();
    const unique: Ambiguity[] = [];

    for (const amb of ambiguities) {
      // Create a key based on type and first source span
      const key = `${amb.type}:${amb.sourceSpans[0].start}:${amb.sourceSpans[0].end}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(amb);
      }
    }

    return unique;
  }

  /**
   * Generate a focused clarification question for a given ambiguity
   */
  generateClarificationQuestion(ambiguity: Ambiguity): string {
    return ambiguity.clarificationQuestion || 'Please clarify the following ambiguity:';
  }

  /**
   * Check if any consequential ambiguities remain unresolved
   */
  hasConsequentialAmbiguities(ambiguities: Ambiguity[]): boolean {
    return ambiguities.some(a => a.severity === 'consequential');
  }

  /**
   * Get only consequential ambiguities
   */
  getConsequentialAmbiguities(ambiguities: Ambiguity[]): Ambiguity[] {
    return ambiguities.filter(a => a.severity === 'consequential');
  }
}