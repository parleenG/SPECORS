import { describe, expect, it } from "vitest";
import { encodePcm16Base64, resampleTo16k, splitPcm16IntoBase64Segments } from "./capture";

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
