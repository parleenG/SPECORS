/**
 * Zod Schemas for SPECORS Intelligence Pipeline
 *
 * Runtime validation at system boundaries per TypeScript rules
 */

import { z } from 'zod';

// Source: TypeScript rules - runtime validation with Zod
// Source: VISION.md - preserve original input as source of truth
// Source: Input types file - these schemas validate the typed interfaces

export const VoiceTranscriptionSchema = z.object({
  text: z.string().min(1, 'Voice transcription text is required'),
  confidence: z.number().min(0).max(1, 'Confidence must be between 0 and 1'),
  durationMs: z.number().min(0, 'Duration must be non-negative'),
  engine: z.string().min(1, 'Voice engine name is required'),
});

export const InputMetadataSchema = z.object({
  characterCount: z.number().min(0, 'Character count must be non-negative'),
  wordCount: z.number().min(0, 'Word count must be non-negative'),
  language: z.string().optional(),
  voiceTranscription: VoiceTranscriptionSchema.optional(),
});

export const InputCaptureSchema = z.object({
  id: z.string().uuid('ID must be a valid UUID'),
  originalText: z.string().min(1, 'Original text is required'),
  inputMode: z.enum(['typed', 'voice'], 'Input mode must be typed or voice'),
  timestamp: z.number().min(0, 'Timestamp must be a valid Unix timestamp'),
  metadata: InputMetadataSchema,
});

// NormalizedInput types
export const TextSpanSchema = z.object({
  start: z.number().min(0, 'Start position must be non-negative'),
  end: z.number().min(0, 'End position must be non-negative'),
}).refine((data) => data.end >= data.start, {
  message: 'End position must be >= start position',
});

export const NormalizedSentenceSchema = z.object({
  index: z.number().min(0, 'Index must be non-negative'),
  text: z.string().min(1, 'Sentence text is required'),
  originalSpan: TextSpanSchema,
  type: z.enum(['requirement', 'constraint', 'exclusion', 'context', 'ambiguous'], 'Sentence type must be valid'),
});

export const TraceabilityEntrySchema = z.object({
  normalizedIndex: z.number().min(0, 'Normalized index must be non-negative'),
  originalSpan: TextSpanSchema,
  transformation: z.enum(['preserved', 'cleaned', 'split', 'merged'], 'Transformation type must be valid'),
});

export const NormalizedInputSchema = z.object({
  captureId: z.string().uuid('Capture ID must be a valid UUID'),
  normalizedText: z.string().min(1, 'Normalized text is required'),
  sentences: z.array(NormalizedSentenceSchema).min(1, 'At least one sentence is required'),
  traceabilityMap: z.array(TraceabilityEntrySchema),
}).refine((data) => data.sentences.length > 0 && data.normalizedText.length > 0, {
  message: 'NormalizedInput must have at least one sentence and non-empty normalized text',
});