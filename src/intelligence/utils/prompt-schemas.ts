/**
 * Zod Schemas for Prompt Types
 *
 * Runtime validation for structured prompt output
 */

import { z } from 'zod';

// Source: TypeScript rules - runtime validation with Zod
// Source: VISION.md - "Optional Suggestions (Not Part of Prompt)" literal separator required

export const PromptSectionSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1, 'Section title is required'),
  content: z.string().min(1, 'Section content is required'),
  order: z.number().min(0, 'Order must be non-negative'),
  sourceRequirementIds: z.array(z.string().uuid()),
  editable: z.boolean(),
});

// CRITICAL: The literal "Optional Suggestions (Not Part of Prompt)" separator
export const SuggestionSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1, 'Suggestion title is required'),
  description: z.string().min(1, 'Suggestion description is required'),
  rationale: z.string().min(1, 'Rationale is required'),
  relatedRequirementIds: z.array(z.string().uuid()),
  separator: z.literal("Optional Suggestions (Not Part of Prompt)"),
});

export const PromptMetadataSchema = z.object({
  generatedAt: z.number().min(0, 'Timestamp must be valid Unix timestamp'),
  modelUsed: z.string().optional(),
  processingTimeMs: z.number().min(0, 'Processing time must be non-negative'),
  version: z.string().min(1, 'Version is required'),
});

export const RequirementCoverageSchema = z.object({
  requirementId: z.string().uuid(),
  covered: z.boolean(),
  sectionIds: z.array(z.string().uuid()),
  notes: z.string().optional(),
});

export const ConstraintCoverageSchema = z.object({
  constraintId: z.string().uuid(),
  preserved: z.boolean(),
  sectionIds: z.array(z.string().uuid()),
  notes: z.string().optional(),
});

export const ExclusionCoverageSchema = z.object({
  exclusionId: z.string().uuid(),
  preserved: z.boolean(),
  sectionIds: z.array(z.string().uuid()),
  notes: z.string().optional(),
});

export const AmbiguityResolutionSchema = z.object({
  ambiguityId: z.string().uuid(),
  resolved: z.boolean(),
  chosenCandidateId: z.string().uuid().optional(),
  clarificationAnswer: z.string().optional(),
});

export const PromptTraceabilitySchema = z.object({
  requirementCoverage: z.array(RequirementCoverageSchema),
  constraintCoverage: z.array(ConstraintCoverageSchema),
  exclusionCoverage: z.array(ExclusionCoverageSchema),
  ambiguityResolution: z.array(AmbiguityResolutionSchema),
});

export const StructuredPromptSchema = z.object({
  id: z.string().uuid(),
  inputId: z.string().uuid(),
  sections: z.array(PromptSectionSchema).min(1, 'At least one section required'),
  suggestions: z.array(SuggestionSchema),
  metadata: PromptMetadataSchema,
  traceability: PromptTraceabilitySchema,
});