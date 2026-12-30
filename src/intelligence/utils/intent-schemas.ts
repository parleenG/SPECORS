/**
 * Zod Schemas for Intent Types
 *
 * Runtime validation for extracted intent structures
 */

import { z } from 'zod';
import { TextSpanSchema } from './schema-validation.js';

// Source: TypeScript rules - runtime validation with Zod
// Source: VISION.md - preserve all requirements, constraints, exclusions

export const RequirementSchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Requirement description is required'),
  sourceSpans: z.array(TextSpanSchema).min(1, 'At least one source span required'),
  category: z.enum(['functional', 'technical', 'quality', 'interface']),
  priority: z.enum(['must', 'should', 'nice']),
  explicit: z.boolean(),
});

export const ConstraintSchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Constraint description is required'),
  sourceSpans: z.array(TextSpanSchema).min(1, 'At least one source span required'),
  type: z.enum(['technology', 'architecture', 'performance', 'security', 'dependency', 'api', 'other']),
  explicit: z.boolean(),
});

export const ExclusionSchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Exclusion description is required'),
  sourceSpans: z.array(TextSpanSchema).min(1, 'At least one source span required'),
  type: z.enum(['technology', 'feature', 'pattern', 'approach', 'dependency']),
  explicit: z.boolean(),
});

export const ContextItemSchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Context description is required'),
  sourceSpans: z.array(TextSpanSchema).min(1, 'At least one source span required'),
  type: z.enum(['existing-code', 'environment', 'team-practice', 'user-preference', 'other']),
});

export const AmbiguityCandidateSchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Candidate description is required'),
  implication: z.string().min(1, 'Implication description is required'),
  confidence: z.number().min(0).max(1, 'Confidence must be between 0 and 1'),
});

export const AmbiguitySchema = z.object({
  id: z.string().uuid(),
  description: z.string().min(1, 'Ambiguity description is required'),
  sourceSpans: z.array(TextSpanSchema).min(1, 'At least one source span required'),
  type: z.enum(['scope', 'technology', 'behavior', 'interface', 'constraint', 'priority']),
  severity: z.enum(['consequential', 'minor']),
  candidates: z.array(AmbiguityCandidateSchema).min(1, 'At least one candidate required'),
  clarificationQuestion: z.string().min(1, 'Clarification question is required'),
});

export const IntentAnalysisSchema = z.object({
  inputId: z.string().uuid(),
  requirements: z.array(RequirementSchema),
  constraints: z.array(ConstraintSchema),
  exclusions: z.array(ExclusionSchema),
  context: z.array(ContextItemSchema),
  ambiguities: z.array(AmbiguitySchema),
  confidence: z.number().min(0).max(1, 'Confidence must be between 0 and 1'),
  extractedAt: z.number().min(0, 'Timestamp must be valid Unix timestamp'),
});