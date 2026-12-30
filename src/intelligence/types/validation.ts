/**
 * Validation Types for SPECORS Intelligence Pipeline
 *
 * Intent-fidelity validation - checking for omissions, inventions, violations
 * Per VISION.md: "every requirement must remain", "do not invent scope"
 */


// Source: VISION.md non-negotiable - zero omissions, zero inventions
// Source: VISION.md non-negotiable - preserve constraints and exclusions
// Source: ROADMAP.md Phase 2 deliverable - intent-fidelity validation

export interface PromptLocation {
  sectionId: string;
  charStart: number;
  charEnd: number;
}

export interface ValidationCheck {
  id: string;
  type: 'omission' | 'invention' | 'exclusion-violation' | 'constraint-violation' | 'ambiguity-unresolved';
  severity: 'critical' | 'warning' | 'info';
  message: string;
  relatedIds: string[]; // requirement/constraint/exclusion/ambiguity IDs
  location?: PromptLocation;
}

export interface ValidationSummary {
  omissions: number;
  inventions: number;
  exclusionViolations: number;
  constraintViolations: number;
  unresolvedAmbiguities: number;
}

export interface FidelityCheck {
  promptId: string;
  inputId: string;
  passed: boolean;
  checks: ValidationCheck[];
  summary: ValidationSummary;
}