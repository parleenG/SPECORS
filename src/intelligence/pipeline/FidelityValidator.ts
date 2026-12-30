/**
 * FidelityValidator — Validate prompt output for intent fidelity
 * Per SPECORS VISION.md non-negotiable rules:
 *   - "Preserve intent. Every meaningful requirement in the original request must remain represented."
 *   - "Do not invent scope. Never silently add features, integrations, constraints, architecture, or implementation decisions."
 *   - "Remove noise, not meaning. Deduplicate repetition and remove filler without deleting useful context."
 *   - "Be transparent. Distinguish user-provided requirements from any optional suggestions."
 *   - "Keep the user in control. The user reviews the structured prompt and chooses when to send it."
 *
 * Checks for:
 *   - Zero omissions: all original requirements present
 *   - Zero inventions: no unrequested features
 *   - Zero constraint violations
 *   - Zero exclusion violations
 *   - Consequential ambiguities resolved
 */

import type { IntentAnalysis } from '../types/intent';
import type { StructuredPrompt } from '../types/prompt';
import type { FidelityCheck, ValidationCheck, ValidationSummary } from '../types/validation';
import type { NormalizedInput } from '../types/input';

/**
 * Validate a structured prompt against the original input for intent fidelity
 */
export class FidelityValidator {
  /**
   * Validate a composed prompt against the original input
   * Returns a fidelity check with all violations flagged
   */
  async validate(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis,
    _input: NormalizedInput
  ): Promise<FidelityCheck> {
    const checks: ValidationCheck[] = [];

    // Check for omissions - all requirements must be present
    const omissionChecks = this.checkOmissions(prompt, analysis);
    checks.push(...omissionChecks);

    // Check for inventions - no unrequested features
    const inventionChecks = this.checkInventions(prompt, analysis);
    checks.push(...inventionChecks);

    // Check for constraint violations
    const constraintChecks = this.checkConstraintViolations(prompt, analysis);
    checks.push(...constraintChecks);

    // Check for exclusion violations
    const exclusionChecks = this.checkExclusionViolations(prompt, analysis);
    checks.push(...exclusionChecks);

    // Check for unresolved consequential ambiguities
    const ambiguityChecks = this.checkUnresolvedAmbiguities(analysis);
    checks.push(...ambiguityChecks);

    // Calculate summary
    const summary = this.calculateSummary(checks);

    // Determine if passed
    const passed = summary.omissions === 0
      && summary.inventions === 0
      && summary.constraintViolations === 0
      && summary.exclusionViolations === 0
      && summary.unresolvedAmbiguities === 0;

    return {
      promptId: prompt.id,
      inputId: analysis.inputId,
      passed,
      checks,
      summary,
    };
  }

  /**
   * Check for omissions - all original requirements must be in the prompt
   */
  private checkOmissions(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis
  ): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const requirementIds = new Set(analysis.requirements.map(r => r.id));
    const coveredIds = new Set<string>();

    // Collect all requirement IDs referenced in prompt sections
    prompt.sections.forEach(section => {
      if (section.sourceRequirementIds) {
        section.sourceRequirementIds.forEach((id: string) => coveredIds.add(id));
      }
    });

    // Find uncovered must-have requirements
    const uncoveredMust = [...requirementIds]
      .filter(id => {
        const req = analysis.requirements.find(r => r.id === id);
        return req && req.priority === 'must' && !coveredIds.has(id);
      });

    if (uncoveredMust.length > 0) {
      checks.push({
        id: `omit-${Date.now()}-${Math.random()}`,
        type: 'omission' as const,
        severity: 'critical' as const,
        message: `${uncoveredMust.length} must-priority requirement(s) omitted from prompt`,
        relatedIds: uncoveredMust,
        location: undefined,
      });
    }

    // Find uncovered should requirements (warning level)
    const uncoveredShould = [...requirementIds]
      .filter(id => {
        const req = analysis.requirements.find(r => r.id === id);
        return req && req.priority === 'should' && !coveredIds.has(id);
      });

    if (uncoveredShould.length > 0) {
      checks.push({
        id: `omit-${Date.now()}-${Math.random()}`,
        type: 'omission' as const,
        severity: 'warning' as const,
        message: `${uncoveredShould.length} should-priority requirement(s) omitted from prompt`,
        relatedIds: uncoveredShould,
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for inventions - no unrequested features should appear in prompt sections
   */
  private checkInventions(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis
  ): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const sectionContent = prompt.sections
      .map(s => s.content)
      .join('\n');

    // Define patterns that typically represent inventions (framework choices, architectural decisions)
    const inventionPatterns = [
      // Framework selections not in original
      /(use react\|React\.createElement\|jsx)/i,
      /(redux\|zustand\|jotai\|recoil)/i,
      /(context api\|createContext)/i,
      /(useEffect\|useMemo\|useRef)/i,
    ];

    for (const pattern of inventionPatterns) {
      if (pattern.test(sectionContent)) {
        // Check if this was actually a requirement
        const wasRequired = analysis.requirements.some(req =>
          req.description.toLowerCase().match(pattern)
        );

        if (!wasRequired) {
          checks.push({
            id: `inv-${Date.now()}-${Math.random()}`,
            type: 'invention' as const,
            severity: 'warning' as const,
            message: 'Potential unrequested feature detected - verify it was not silently added to prompt',
            relatedIds: [],
            location: undefined,
          });
          break; // Report one at a time to avoid noise
        }
      }
    }

    return checks;
  }

  /**
   * Check for constraint violations - all constraints must be preserved
   */
  private checkConstraintViolations(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis
  ): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const constraintIds = new Set(analysis.constraints.map(c => c.id));

    // Check if constraints section exists and has content
    const hasConstraintsSection = prompt.sections.some(s => s.title === 'Constraints');

    if (analysis.constraints.length > 0 && !hasConstraintsSection) {
      checks.push({
        id: `constr-viol-${Date.now()}-${Math.random()}`,
        type: 'constraint-violation' as const,
        severity: 'warning' as const,
        message: 'Constraints from original input missing from prompt - may be violated during implementation',
        relatedIds: [...constraintIds],
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for exclusion violations - all exclusions must be preserved
   */
  private checkExclusionViolations(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis
  ): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const exclusionIds = new Set(analysis.exclusions.map(e => e.id));

    // Check if exclusions section exists
    const hasExclusionsSection = prompt.sections.some(s => s.title === 'Exclusions');

    if (analysis.exclusions.length > 0 && !hasExclusionsSection) {
      checks.push({
        id: `excl-viol-${Date.now()}-${Math.random()}`,
        type: 'exclusion-violation' as const,
        severity: 'critical' as const,
        message: 'Exclusions from original input missing from prompt - scope may have expanded unintentionally',
        relatedIds: [...exclusionIds],
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for unresolved consequential ambiguities
   */
  private checkUnresolvedAmbiguities(analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];

    const consequential = analysis.ambiguities.filter(a => a.severity === 'consequential');

    if (consequential.length > 0) {
      checks.push({
        id: `amb-${Date.now()}-${Math.random()}`,
        type: 'ambiguity-unresolved' as const,
        severity: 'critical' as const,
        message: `${consequential.length} consequential ambiguity(ies) remain unresolved`,
        relatedIds: consequential.map(a => a.id),
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Calculate validation summary from checks
   */
  private calculateSummary(checks: ValidationCheck[]): ValidationSummary {
    return {
      omissions: checks.filter(c => c.type === 'omission').length,
      inventions: checks.filter(c => c.type === 'invention').length,
      constraintViolations: checks.filter(c => c.type === 'constraint-violation').length,
      exclusionViolations: checks.filter(c => c.type === 'exclusion-violation').length,
      unresolvedAmbiguities: checks.filter(c => c.type === 'ambiguity-unresolved').length,
    };
  }
}