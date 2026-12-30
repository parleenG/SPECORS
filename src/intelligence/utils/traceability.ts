/**
 * Traceability Utilities for SPECORS Intelligence Pipeline
 *
 * Maintains source-to-output mapping for fidelity validation
 * Per VISION.md: "original wording stays yours"
 */

import type { TextSpan, TraceabilityEntry } from '../types/input.js';

// Source: VISION.md non-negotiable - original wording stays original
// Source: Fidelity validation requirement - traceability for verification
// Source: Architect plan - traceability as first-class

export function createTextSpan(start: number, end: number): TextSpan {
  if (end < start) {
    throw new Error('End position must be >= start position');
  }
  return { start, end };
}

export function createTraceabilityEntry(
  normalizedIndex: number,
  originalSpan: TextSpan,
  transformation: 'preserved' | 'cleaned' | 'split' | 'merged'
): TraceabilityEntry {
  return {
    normalizedIndex,
    originalSpan,
    transformation,
  };
}

export function spanToText(originalText: string, span: TextSpan): string {
  return originalText.slice(span.start, span.end);
}

export function mergeSpans(spans: TextSpan[]): TextSpan {
  if (spans.length === 0) {
    throw new Error('Cannot merge empty span array');
  }
  const minStart = Math.min(...spans.map((s) => s.start));
  const maxEnd = Math.max(...spans.map((s) => s.end));
  return createTextSpan(minStart, maxEnd);
}

export function spanContains(outer: TextSpan, inner: TextSpan): boolean {
  return inner.start >= outer.start && inner.end <= outer.end;
}

export function spansOverlap(a: TextSpan, b: TextSpan): boolean {
  return a.start < b.end && b.start < a.end;
}

export function getTraceabilityCoverage(
  traceabilityMap: TraceabilityEntry[],
  originalText: string
): { covered: number; total: number; percentage: number } {
  if (traceabilityMap.length === 0) {
    return { covered: 0, total: originalText.length, percentage: 0 };
  }

  const coveredChars = traceabilityMap.reduce((sum, entry) => {
    const span = entry.originalSpan;
    return sum + (span.end - span.start);
  }, 0);

  return {
    covered: coveredChars,
    total: originalText.length,
    percentage: originalText.length > 0 ? (coveredChars / originalText.length) * 100 : 0,
  };
}

export function findOriginalTextForNormalized(
  originalText: string,
  traceabilityMap: TraceabilityEntry[],
  normalizedIndex: number
): string {
  const entry = traceabilityMap.find((e) => e.normalizedIndex === normalizedIndex);
  if (!entry) {
    return '';
  }
  return spanToText(originalText, entry.originalSpan);
}