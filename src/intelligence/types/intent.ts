/**
 * Intent Types for SPECORS Intelligence Pipeline
 *
 * Structured extraction of requirements, constraints, exclusions, context
 * Per VISION.md: "every requirement must remain", "do not invent scope"
 */

import type { TextSpan } from './input.js';

// Source: VISION.md non-negotiable - all requirements must remain
// Source: VISION.md non-negotiable - do not invent scope (never add features not requested)
// Source: ROADMAP.md Phase 2 deliverable - intent and requirement extraction

export interface Requirement {
  id: string;
  description: string;
  sourceSpans: TextSpan[];
  category: 'functional' | 'technical' | 'quality' | 'interface';
  priority: 'must' | 'should' | 'nice';
  explicit: boolean; // true = explicitly stated, false = inferred (should never happen per VISION)
}

export interface Constraint {
  id: string;
  description: string;
  sourceSpans: TextSpan[];
  type: 'technology' | 'architecture' | 'performance' | 'security' | 'dependency' | 'api' | 'other';
  explicit: boolean;
}

export interface Exclusion {
  id: string;
  description: string;
  sourceSpans: TextSpan[];
  type: 'technology' | 'feature' | 'pattern' | 'approach' | 'dependency' | 'other';
  explicit: boolean;
}

export interface ContextItem {
  id: string;
  description: string;
  sourceSpans: TextSpan[];
  type: 'existing-code' | 'environment' | 'team-practice' | 'user-preference' | 'other';
}

export interface Ambiguity {
  id: string;
  description: string;
  sourceSpans: TextSpan[];
  type: 'scope' | 'technology' | 'behavior' | 'interface' | 'constraint' | 'priority';
  severity: 'consequential' | 'minor'; // consequential = must clarify, minor = informational
  candidates: AmbiguityCandidate[];
  clarificationQuestion: string;
}

export interface AmbiguityCandidate {
  id: string;
  description: string;
  implication: string; // what choosing this would mean
  confidence: number; // model's confidence in this interpretation
}

export interface IntentAnalysis {
  inputId: string;
  requirements: Requirement[];
  constraints: Constraint[];
  exclusions: Exclusion[];
  context: ContextItem[];
  ambiguities: Ambiguity[];
  confidence: number; // 0-1 overall confidence
  extractedAt: number;
}