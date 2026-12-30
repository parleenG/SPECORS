/**
 * Prompt Types for SPECORS Intelligence Pipeline
 *
 * Structured prompt generation for user review
 * Per VISION.md: "Optional Suggestions (Not Part of Prompt)" literal separator required
 */


// Source: VISION.md non-negotiable - all requirements must remain
// Source: VISION.md non-negotiable - "Optional Suggestions (Not Part of Prompt)" literal separator
// Source: ROADMAP.md Phase 2 deliverable - structured prompt generation

export interface PromptSection {
  id: string;
  title: string;
  content: string;
  order: number;
  sourceRequirementIds: string[];
  editable: boolean;
}

export interface Suggestion {
  id: string;
  title: string;
  description: string;
  rationale: string;
  relatedRequirementIds: string[];
  // CRITICAL: This literal string MUST appear in output as separator
  separator: "Optional Suggestions (Not Part of Prompt)";
}

export interface PromptMetadata {
  generatedAt: number;
  modelUsed?: string;
  processingTimeMs: number;
  version: string;
}

export interface PromptTraceability {
  requirementCoverage: RequirementCoverage[];
  constraintCoverage: ConstraintCoverage[];
  exclusionCoverage: ExclusionCoverage[];
  ambiguityResolution: AmbiguityResolution[];
}

export interface RequirementCoverage {
  requirementId: string;
  covered: boolean;
  sectionIds: string[];
  notes?: string;
}

export interface ConstraintCoverage {
  constraintId: string;
  preserved: boolean;
  sectionIds: string[];
  notes?: string;
}

export interface ExclusionCoverage {
  exclusionId: string;
  preserved: boolean;
  sectionIds: string[];
  notes?: string;
}

export interface AmbiguityResolution {
  ambiguityId: string;
  resolved: boolean;
  chosenCandidateId?: string;
  clarificationAnswer?: string;
}

export interface StructuredPrompt {
  id: string;
  inputId: string;
  sections: PromptSection[];
  suggestions: Suggestion[];
  metadata: PromptMetadata;
  traceability: PromptTraceability;
}