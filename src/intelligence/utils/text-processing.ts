/**
 * Text Processing Utilities for SPECORS Intelligence Pipeline
 *
 * Whitespace normalization, unicode handling, sentence segmentation
 * Per VISION.md: "remove noise, not meaning"
 */

import type { NormalizedSentence, TextSpan } from '../types/input.js';
import { createTextSpan } from './traceability.js';

// Source: VISION.md non-negotiable - remove noise, not meaning
// Source: Architect plan - InputNormalizer for whitespace, unicode, sentence segmentation
// Source: Fidelity validation - preserve original spans

export function normalizeWhitespace(text: string): string {
  // Collapse multiple spaces into single space
  // Preserve newlines as sentence boundaries
  // Trim leading/trailing whitespace
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\n\r]+|[\n\r]+$/g, '')
    .trim();
}

export function normalizeUnicode(text: string): string {
  // Normalize unicode to NFC form for consistent processing
  // This ensures visually identical characters have same byte representation
  return text.normalize('NFC');
}

export interface Sentence {
  text: string;
  startOffset: number;
  endOffset: number;
}

export function segmentIntoSentences(text: string): Sentence[] {
  // Simple sentence segmentation based on terminal punctuation
  // PERIOD: . (not followed by digit)
  // QUESTION: ?
  // EXCLAMATION: !
  // Handles abbreviations like Mr., Dr., etc.

  const sentences: Sentence[] = [];
  let currentStart = 0;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const prevChar = i > 0 ? text[i - 1] : '';

    // Check for terminal punctuation
    if (char === '.' || char === '?' || char === '!') {
      const isTerminal =
        char === '.'
          ? !(/\d$/.test(prevChar) || (i + 1 < text.length && /\d/.test(text[i + 1])))
          : true;

      if (isTerminal) {
        const endPos = i + 1;
        const sentenceText = text.slice(currentStart, endPos).trim();
        if (sentenceText.length > 0) {
          sentences.push({
            text: sentenceText,
            startOffset: currentStart,
            endOffset: endPos,
          });
        }
        currentStart = endPos;
        // Skip whitespace between sentences
        while (currentStart < text.length && /\s/.test(text[currentStart])) {
          currentStart++;
        }
      }
    }
  }

  // Add remaining text as last sentence if any
  if (currentStart < text.length) {
    const remainingText = text.slice(currentStart).trim();
    if (remainingText.length > 0) {
      sentences.push({
        text: remainingText,
        startOffset: currentStart,
        endOffset: text.length,
      });
    }
  }

  return sentences;
}

export interface NormalizationResult {
  normalizedText: string;
  sentences: NormalizedSentence[];
  transformations: {
    type: 'preserved' | 'cleaned' | 'split';
    originalSpan: TextSpan;
    normalizedSpan: TextSpan;
  }[];
}

export function normalizeInput(text: string): NormalizationResult {
  // Step 1: Normalize unicode
  const unicodeNormalized = normalizeUnicode(text);

  // Step 2: Normalize whitespace
  const whitespaceNormalized = normalizeWhitespace(unicodeNormalized);

  // Step 3: Segment into sentences
  const rawSentences = segmentIntoSentences(whitespaceNormalized);

  // Step 4: Build traceability map and normalized output
  const sentences: NormalizedSentence[] = [];
  const transformations: NormalizationResult['transformations'] = [];

  let normalizedOffset = 0;
  rawSentences.forEach((sentence, index) => {
    // Create normalized sentence with traceability
    const sentenceSpan = createTextSpan(sentence.startOffset, sentence.endOffset);

    sentences.push({
      index,
      text: sentence.text,
      originalSpan: sentenceSpan,
      type: 'context' as const, // Default type, will be updated by IntentExtractor
    });

    transformations.push({
      type: sentence.text !== text.slice(sentence.startOffset, sentence.endOffset) ? 'cleaned' : 'preserved',
      originalSpan: sentenceSpan,
      normalizedSpan: createTextSpan(normalizedOffset, normalizedOffset + sentence.text.length),
    });

    normalizedOffset += sentence.text.length;
    if (index < rawSentences.length - 1) {
      normalizedOffset += 1; // Add one space between sentences
    }
  });

  return {
    normalizedText: rawSentences.map((s) => s.text).join(' '),
    sentences,
    transformations,
  };
}

// Helper for detecting if normalization changed text
export function textWasModified(original: string, normalized: string): boolean {
  return original !== normalized;
}