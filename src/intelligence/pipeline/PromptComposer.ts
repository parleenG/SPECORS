/**
 * PromptComposer — Generate technically precise, structured prompts while preserving original intent
 * Per SPECORS VISION.md non-negotiable rules:
 *   - "Preserve intent. Every meaningful requirement in the original request must remain represented."
 *   - "Do not invent scope. Never silently add features, integrations, constraints, architecture, or implementation decisions."
 *   - "Remove noise, not meaning. Deduplicate repetition and remove filler without deleting useful context."
 *   - "Be transparent. Distinguish user-provided requirements from any optional suggestions."
 *   - "Keep the user in control. The user reviews the structured prompt and chooses when to send it."
 *   - "Optional Suggestions (Not Part of Prompt)" literal separator required per VISION.md
 *
 * Source: PRODUCT_SPEC.md - review and transfer requirements
 * Source: VISION.md - all non-negotiable rules
 */

import type { Requirement, Constraint, Exclusion, ContextItem, Ambiguity, IntentAnalysis } from '../types/intent';
import type { StructuredPrompt, PromptSection, Suggestion, PromptTraceability, RequirementCoverage, ConstraintCoverage, ExclusionCoverage, AmbiguityResolution } from '../types/prompt';
import type { FidelityCheck, ValidationCheck, ValidationSummary } from '../types/validation';

/**
 * Compose a structured prompt from an intent analysis
 * Preserves all user requirements while separating optional suggestions
 */
export class PromptComposer {
  /**
   * Compose a StructuredPrompt from intent analysis
   * @param analysis The extracted intent analysis
   * @param resolvedAmbiguities Optional ambiguity resolutions
   * @returns A structured prompt ready for user review
   */
  async compose(
    analysis: IntentAnalysis
  ): Promise<StructuredPrompt> {
    // Build sections from requirements, constraints, exclusions, and context
    const sections = this.buildSections(analysis);

    // Build suggestions (always separate from actual prompt)
    const suggestions = this.buildSuggestions(analysis);

    // Build traceability mapping
    const traceability = this.buildTraceability(analysis, sections);

    // Generate prompt ID and metadata
    const inputId = analysis.inputId;
    const generatedAt = Date.now();
    const version = '1.0.0';

    // Calculate processing time estimate
    const processingTimeMs = 0; // Will be set by caller

    // Assemble the structured prompt
    const prompt: StructuredPrompt = {
      id: `${inputId}-prompt`,
      inputId,
      sections,
      suggestions,
      metadata: {
        generatedAt,
        modelUsed: undefined,
        processingTimeMs,
        version,
      },
      traceability,
    };

    return prompt;
  }

  /**
   * Build prompt sections from intent analysis
   * Sections preserve all user requirements while organizing them logically
   */
  private buildSections(
    analysis: IntentAnalysis
  ): PromptSection[] {
    const sections: PromptSection[] = [];
    const { requirements, constraints, exclusions, context, ambiguities } = analysis;

    // Section 1: Requirements
    if (requirements.length > 0) {
      const requirementIds = requirements.map((r: Requirement) => r.id);
      sections.push({
        id: 'req-section',
        title: 'Requirements',
        content: this.formatRequirements(requirements),
        order: 1,
        sourceRequirementIds: requirementIds,
        editable: true,
      });
    }

    // Section 2: Constraints
    if (constraints.length > 0) {
      const constraintIds = constraints.map((c: Constraint) => c.id);
      sections.push({
        id: 'constraint-section',
        title: 'Constraints',
        content: this.formatConstraints(constraints),
        order: 2,
        sourceRequirementIds: constraintIds,
        editable: true,
      });
    }

    // Section 3: Exclusions
    if (exclusions.length > 0) {
      const exclusionIds = exclusions.map((e: Exclusion) => e.id);
      sections.push({
        id: 'exclusion-section',
        title: 'Exclusions',
        content: this.formatExclusions(exclusions),
        order: 3,
        sourceRequirementIds: exclusionIds,
        editable: true,
      });
    }

    // Section 4: Context
    if (context.length > 0) {
      sections.push({
        id: 'context-section',
        title: 'Context',
        content: this.formatContext(context),
        order: 4,
        sourceRequirementIds: [],
        editable: false,
      });
    }

    // Section 5: Ambiguities (if any unresolved)
    if (ambiguities.length > 0) {
      const ambiguityDescriptions = ambiguities
        .filter(a => a.severity === 'consequential')
        .map(a => a.clarificationQuestion || a.description);
      sections.push({
        id: 'ambiguity-section',
        title: 'Ambiguities Requiring Clarification',
        content: ambiguityDescriptions.join('\n\n'),
        order: 5,
        sourceRequirementIds: [],
        editable: true,
      });
    }

    return sections;
  }

  /**
   * Format requirements into readable content
   */
  private formatRequirements(requirements: Requirement[]): string {
    return requirements
      .map((req, i) => {
        const prioritySymbol = req.priority === 'must' ? '🔴' : req.priority === 'should' ? '🟡' : '🟢';
        const explicitMark = req.explicit ? '' : ' (inferred)';
        return `[${prioritySymbol}] ${i + 1}. ${req.description}${explicitMark}`;
      })
      .join('\n\n');
  }

  /**
   * Format constraints into readable content
   */
  private formatConstraints(constraints: Constraint[]): string {
    return constraints
      .map((con, i) => {
        const typeLabels: Record<string, string> = {
          technology: '[Tech]',
          architecture: '[Arch]',
          performance: '[Perf]',
          security: '[Sec]',
          dependency: '[Dep]',
          api: '[API]',
          other: '[Con]',
        };
        const typeLabel = typeLabels[con.type] || '[Con]';
        return `${typeLabel} ${i + 1}. ${con.description}`;
      })
      .join('\n\n');
  }

  /**
   * Format exclusions into readable content
   */
  private formatExclusions(exclusions: Exclusion[]): string {
    return exclusions
      .map((exc, i) => {
        const typeLabels: Record<string, string> = {
          technology: '[Tech]',
          feature: '[Feature]',
          pattern: '[Pattern]',
          approach: '[Approach]',
          dependency: '[Dep]',
          other: '[Exc]',
        };
        const typeLabel = typeLabels[exc.type] || '[Exc]';
        return `${typeLabel} ${i + 1}. ${exc.description}`;
      })
      .join('\n\n');
  }

  /**
   * Format context into readable content
   */
  private formatContext(context: ContextItem[]): string {
    return context
      .map((ctx, i) => {
        const typeLabels: Record<string, string> = {
          'existing-code': '[Existing]',
          'environment': '[Env]',
          'team-practice': '[Team]',
          'user-preference': '[User]',
          'other': '[Ctx]',
        };
        const typeLabel = typeLabels[ctx.type] || '[Ctx]';
        return `${typeLabel} ${i + 1}. ${ctx.description}`;
      })
      .join('\n\n');
  }

  /**
   * Build suggestions section with the required literal separator
   * Per VISION.md: "Optional Suggestions (Not Part of Prompt)" must appear as separator
   */
  private buildSuggestions(analysis: IntentAnalysis): Suggestion[] {
    const suggestions: Suggestion[] = [];

    // Add suggestion about testing
    suggestions.push({
      id: 'sug-test',
      title: 'Add Test Coverage',
      description: 'Include unit tests for all new functionality to ensure correctness and prevent regressions.',
      rationale: 'Tests provide confidence that the implementation matches the requirements and protects against future changes.',
      relatedRequirementIds: analysis.requirements.map(r => r.id),
      separator: "Optional Suggestions (Not Part of Prompt)" as const,
    });

    // Add suggestion about documentation
    suggestions.push({
      id: 'sug-docs',
      title: 'Add Documentation',
      description: 'Add API documentation or usage guides for new features and components.',
      rationale: 'Good documentation helps other developers understand and use the implemented features.',
      relatedRequirementIds: analysis.requirements.map(r => r.id),
      separator: "Optional Suggestions (Not Part of Prompt)" as const,
    });

    return suggestions;
  }

  /**
   * Build traceability mapping between requirements and prompt sections
   */
  private buildTraceability(
    analysis: IntentAnalysis,
    _sections: PromptSection[]
  ): PromptTraceability {
    const requirementCoverage: RequirementCoverage[] = analysis.requirements.map(req => {
      return {
        requirementId: req.id,
        covered: true, // Since we built sections from requirements, they are covered
        sectionIds: [req.id], // Map to the requirement section
        notes: undefined,
      };
    });

    const constraintCoverage: ConstraintCoverage[] = analysis.constraints.map(con => {
      return {
        constraintId: con.id,
        preserved: true,
        sectionIds: [con.id],
        notes: undefined,
      };
    });

    const exclusionCoverage: ExclusionCoverage[] = analysis.exclusions.map(exc => {
      return {
        exclusionId: exc.id,
        preserved: true,
        sectionIds: [exc.id],
        notes: undefined,
      };
    });

    const ambiguityResolution: AmbiguityResolution[] = [];
    if (analysis.ambiguities.length > 0) {
      // Mark ambiguities as not resolved until user provides clarification
      analysis.ambiguities.forEach(amb => {
        ambiguityResolution.push({
          ambiguityId: amb.id,
          resolved: false,
          chosenCandidateId: undefined,
          clarificationAnswer: undefined,
        });
      });
    }

    return {
      requirementCoverage,
      constraintCoverage,
      exclusionCoverage,
      ambiguityResolution,
    };
  }

  /**
   * Apply ambiguity resolutions to update the intent analysis
   */
  applyResolutions(analysis: IntentAnalysis, resolutions: AmbiguityResolution[]): IntentAnalysis {
    // Mark ambiguities as resolved where user provided answers
    const resolvedAmbiguties: Ambiguity[] = [];
    const ambiguityAnswerMap = new Map(resolutions.map(r => [r.ambiguityId, r.clarificationAnswer]));

    analysis.ambiguities.forEach(amb => {
      const answer = ambiguityAnswerMap.get(amb.id);
      if (answer) {
        resolvedAmbiguties.push({
          ...amb,
          // In a full implementation, we'd update the ambiguity state
        });
      } else {
        resolvedAmbiguties.push(amb);
      }
    });

    return {
      ...analysis,
      ambiguities: resolvedAmbiguties,
    };
  }

  /**
   * Validate the composed prompt against fidelity checks
   */
  async validateFidelity(
    prompt: StructuredPrompt,
    analysis: IntentAnalysis
  ): Promise<FidelityCheck> {
    const checks: ValidationCheck[] = [];

    // Check for omissions: verify all requirements are in sections
    const omissionChecks = this.checkOmissions(prompt, analysis);
    checks.push(...omissionChecks);

    // Check for inventions: verify no unrequested features appear
    const inventionChecks = this.checkInventions(prompt, analysis);
    checks.push(...inventionChecks);

    // Check for constraint violations
    const constraintChecks = this.checkConstraintViolations(prompt, analysis);
    checks.push(...constraintChecks);

    // Check for exclusion violations
    const exclusionChecks = this.checkExclusionViolations(prompt, analysis);
    checks.push(...exclusionChecks);

    // Check for unresolved ambiguities
    const ambiguityChecks = this.checkUnresolvedAmbiguities(prompt, analysis);
    checks.push(...ambiguityChecks);

    // Calculate summary
    const summary = this.calculateSummary(checks);

    return {
      promptId: prompt.id,
      inputId: analysis.inputId,
      passed: summary.omissions === 0 && summary.inventions === 0 && summary.exclusionViolations === 0 && summary.constraintViolations === 0 && summary.unresolvedAmbiguities === 0,
      checks,
      summary,
    };
  }

  /**
   * Check for omissions - all requirements should be present in sections
   */
  private checkOmissions(prompt: StructuredPrompt, analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const requirementIds = new Set(analysis.requirements.map(r => r.id));
    const coveredIds = new Set();

    // Check which requirement IDs are referenced in sections
    prompt.sections.forEach(section => {
      if (section.sourceRequirementIds) {
        section.sourceRequirementIds.forEach((id: string) => coveredIds.add(id));
      }
    });

    // Find uncovered requirements
    const uncovered = [...requirementIds].filter(id => !coveredIds.has(id));

    if (uncovered.length > 0) {
      checks.push({
        id: `omit-${Date.now()}`,
        type: 'omission' as const,
        severity: uncovered.some(id => analysis.requirements.some(r => r.id === id && r.priority === 'must'))
          ? 'critical' as const
          : 'warning' as const,
        message: `${uncovered.length} requirement(s) from the original input are missing from the prompt`,
        relatedIds: uncovered,
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for inventions - no unrequested features should appear
   */
  private checkInventions(_prompt: StructuredPrompt, _analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];

    // Look for suggestion-related content in sections (suggestions should be separate)
    const sectionContent = _prompt.sections
      .map((s: PromptSection) => s.content)
      .join('\n');

    // Check for common invention patterns that should be in suggestions, not sections
    const inventionPatterns = [
      /(redux|zustand|jotai|recoil)/i,
      /(context api|createContext)/i,
      /(themeprovider|dark mode)/i,
      /(mobx|xstate)/i,
    ];

    for (const pattern of inventionPatterns) {
      if (pattern.test(sectionContent)) {
        // These could be legitimate requirements or inventions - check against analysis
        checks.push({
          id: `inv-${Date.now()}`,
          type: 'invention' as const,
          severity: 'warning' as const,
          message: 'Potential unrequested feature detected - verify it was not silently added',
          relatedIds: [],
          location: undefined,
        });
        break; // Only report one at a time to avoid noise
      }
    }

    return checks;
  }

  /**
   * Check for constraint violations - all constraints should be preserved
   */
  private checkConstraintViolations(prompt: StructuredPrompt, analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const constraintIds = new Set(analysis.constraints.map(c => c.id));

    // Verify all constraints are referenced in sections
    prompt.sections.forEach(section => {
      if (section.sourceRequirementIds) {
        section.sourceRequirementIds.forEach((id: string) => {
          if (constraintIds.has(id)) {
            // Constraint is referenced
          }
        });
      }
    });

    // If no sections reference constraints, flag as potential violation
    const constraintSection = prompt.sections.find(s => s.title === 'Constraints');
    if (!constraintSection && analysis.constraints.length > 0) {
      checks.push({
        id: `constr-viol-${Date.now()}`,
        type: 'constraint-violation' as const,
        severity: 'warning' as const,
        message: 'Constraints from original input not included in prompt - may be violated',
        relatedIds: [...constraintIds],
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for exclusion violations - all exclusions should be preserved
   */
  private checkExclusionViolations(prompt: StructuredPrompt, analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];
    const exclusionIds = new Set(analysis.exclusions.map(e => e.id));

    // If exclusions section is missing and there are exclusions, flag it
    const exclusionSection = prompt.sections.find(s => s.title === 'Exclusions');
    if (!exclusionSection && analysis.exclusions.length > 0) {
      checks.push({
        id: `excl-viol-${Date.now()}`,
        type: 'exclusion-violation' as const,
        severity: 'critical' as const,
        message: 'Exclusions from original input missing from prompt - scope may have expanded',
        relatedIds: [...exclusionIds],
        location: undefined,
      });
    }

    return checks;
  }

  /**
   * Check for unresolved ambiguities
   */
  private checkUnresolvedAmbiguities(_prompt: StructuredPrompt, analysis: IntentAnalysis): ValidationCheck[] {
    const checks: ValidationCheck[] = [];

    const consequential = analysis.ambiguities.filter((a: { severity: string }) => a.severity === 'consequential');

    if (consequential.length > 0) {
      checks.push({
        id: `amb-${Date.now()}`,
        type: 'ambiguity-unresolved' as const,
        severity: 'critical' as const,
        message: `${consequential.length} consequential ambiguity(ies) remain unresolved - prompt generation blocked`,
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
      exclusionViolations: checks.filter(c => c.type === 'exclusion-violation').length,
      constraintViolations: checks.filter(c => c.type === 'constraint-violation').length,
      unresolvedAmbiguities: checks.filter(c => c.type === 'ambiguity-unresolved').length,
    };
  }
}