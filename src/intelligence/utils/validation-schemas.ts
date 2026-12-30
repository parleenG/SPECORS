/**
 * Zod Schemas for Validation Types
 *
 * Runtime validation for fidelity checks
 */

import { z } from 'zod';

// Source: TypeScript rules - runtime validation with Zod
// Source: VISION.md - fidelity validation for omissions, inventions, violations

export const PromptLocationSchema = z.object({
  sectionId: z.string().uuid(),
  charStart: z.number().min(0, 'Character start must be non-negative'),
  charEnd: z.number().min(0, 'Character end must be non-negative'),
}).refine((data) => data.charEnd >= data.charStart, {
  message: 'charEnd must be >= charStart',
});

export const ValidationCheckSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['omission', 'invention', 'exclusion-violation', 'constraint-violation', 'ambiguity-unresolved']),
  severity: z.enum(['critical', 'warning', 'info']),
  message: z.string().min(1, 'Validation message is required'),
  relatedIds: z.array(z.string().uuid()),
  location: PromptLocationSchema.optional(),
});

export const ValidationSummarySchema = z.object({
  omissions: z.number().min(0, 'Omissions count must be non-negative'),
  inventions: z.number().min(0, 'Inventions count must be non-negative'),
  exclusionViolations: z.number().min(0, 'Exclusion violations count must be non-negative'),
  constraintViolations: z.number().min(0, 'Constraint violations count must be non-negative'),
  unresolvedAmbiguities: z.number().min(0, 'Unresolved ambiguities count must be non-negative'),
});

export const FidelityCheckSchema = z.object({
  promptId: z.string().uuid(),
  inputId: z.string().uuid(),
  passed: z.boolean(),
  checks: z.array(ValidationCheckSchema),
  summary: ValidationSummarySchema,
});