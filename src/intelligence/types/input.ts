/**
 * Input Types for SPECORS Intelligence Pipeline
 *
 * Preserves original user input as source of truth with traceability
 */

// InputCapture - preserves original user input as source of truth
export interface InputCapture {
  id: string;
  originalText: string;
  inputMode: 'typed' | 'voice';
  timestamp: number;
  metadata: InputMetadata;
}

export interface InputMetadata {
  characterCount: number;
  wordCount: number;
  language?: string;
  voiceTranscription?: VoiceTranscription;
}

export interface VoiceTranscription {
  text: string;
  confidence: number;
  durationMs: number;
  engine: string;
}

// NormalizedInput - cleaned but traceable to original
export interface NormalizedInput {
  captureId: string;
  normalizedText: string;
  sentences: NormalizedSentence[];
  traceabilityMap: TraceabilityEntry[];
}

export interface NormalizedSentence {
  index: number;
  text: string;
  originalSpan: TextSpan;
  type: 'requirement' | 'constraint' | 'exclusion' | 'context' | 'ambiguous';
}

export interface TextSpan {
  start: number;
  end: number;
}

export interface TraceabilityEntry {
  normalizedIndex: number;
  originalSpan: TextSpan;
  transformation: 'preserved' | 'cleaned' | 'split' | 'merged';
}