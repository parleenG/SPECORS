import { describe, expect, it } from "vitest";
import { encodePcm16Base64, resampleTo16k, SilenceTurnDetector, splitPcm16IntoBase64Segments } from "./capture";

describe("local speech audio preparation", () => {
  it("resamples one second of 48 kHz audio to 16 kHz", () => {
    const input = new Float32Array(48_000);
    for (let index = 0; index < input.length; index += 1) {
      input[index] = Math.sin((2 * Math.PI * 440 * index) / 48_000) * 0.4;
    }
    const output = resampleTo16k(input, 48_000);
    expect(output).toHaveLength(16_000);
    expect(output.some((sample) => sample !== 0)).toBe(true);
  });

  it("clamps out-of-range and non-finite samples safely", () => {
    const output = resampleTo16k(new Float32Array([-2, 0, 2, Number.NaN]), 16_000);
    expect(Array.from(output)).toEqual([-32768, 0, 32767, 0]);
  });

  it("rejects an invalid sample rate", () => {
    expect(() => resampleTo16k(new Float32Array([0]), 0)).toThrow("invalid sample rate");
  });

  it("encodes PCM16 bytes as base64", () => {
    const encoded = encodePcm16Base64(new Int16Array([0, 32767, -32768]));
    expect(atob(encoded).length).toBe(6);
  });
});


describe("long-session transcription segmentation", () => {
  it("splits audio into ordered segments no longer than the configured duration", () => {
    const samples = new Int16Array(16_000 * 65);
    samples.fill(1200);
    const segments = splitPcm16IntoBase64Segments(samples, 30);
    expect(segments).toHaveLength(3);
    expect(atob(segments[0]).length).toBe(16_000 * 30 * 2);
    expect(atob(segments[1]).length).toBe(16_000 * 30 * 2);
    expect(atob(segments[2]).length).toBe(16_000 * 5 * 2);
  });

  it("rejects invalid segment durations", () => {
    expect(() => splitPcm16IntoBase64Segments(new Int16Array(16_000), 0)).toThrow();
  });
});


describe("local silence turn detection", () => {
  it("does not end before speech, then completes after sustained silence", () => {
    const detector = new SilenceTurnDetector(0.02, 1_000);
    expect(detector.observe(new Float32Array(512), 0)).toBe(false);
    const speech = new Float32Array(512).fill(0.1);
    expect(detector.observe(speech, 100)).toBe(false);
    expect(detector.observe(new Float32Array(512), 200)).toBe(false);
    expect(detector.observe(new Float32Array(512), 1_199)).toBe(false);
    expect(detector.observe(new Float32Array(512), 1_200)).toBe(true);
    expect(detector.observe(new Float32Array(512), 2_500)).toBe(false);
  });

  it("resets the silence window when speech resumes", () => {
    const detector = new SilenceTurnDetector(0.02, 1_000);
    const speech = new Float32Array(512).fill(0.1);
    detector.observe(speech, 0);
    detector.observe(new Float32Array(512), 100);
    detector.observe(speech, 900);
    expect(detector.observe(new Float32Array(512), 1_000)).toBe(false);
    expect(detector.observe(new Float32Array(512), 1_999)).toBe(false);
    expect(detector.observe(new Float32Array(512), 2_000)).toBe(true);
  });
});
