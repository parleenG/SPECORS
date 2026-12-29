import { describe, expect, it } from "vitest";
import { resampleFloat32To16k, StreamingFloat32Resampler } from "./resample-float";

describe("resampleFloat32To16k", () => {
  it("returns an independent copy when input is already 16 kHz", () => {
    const input = new Float32Array([0, 0.25, -0.5]);
    const output = resampleFloat32To16k(input, 16_000);
    expect(output).toEqual(input);
    expect(output).not.toBe(input);
  });

  it("downsamples a 48 kHz block to one third its sample count", () => {
    const input = new Float32Array(4_800).fill(0.25);
    const output = resampleFloat32To16k(input, 48_000);
    expect(output).toHaveLength(1_600);
    expect(output.every((sample) => sample === 0.25)).toBe(true);
  });

  it("upsamples 8 kHz input to 16 kHz with linear interpolation", () => {
    const output = resampleFloat32To16k(new Float32Array([0, 1]), 8_000);
    expect(output).toHaveLength(4);
    expect(output[0]).toBe(0);
    expect(output[1]).toBe(0.5);
    expect(output[2]).toBe(1);
  });

  it("normalizes non-finite and out-of-range samples", () => {
    const output = resampleFloat32To16k(new Float32Array([Number.NaN, 2, -2]), 16_000);
    expect([...output]).toEqual([0, 1, -1]);
  });

  it("rejects invalid source sample rates", () => {
    expect(() => resampleFloat32To16k(new Float32Array([1]), 0)).toThrow(/invalid sample rate/i);
    expect(() => resampleFloat32To16k(new Float32Array([1]), Number.NaN)).toThrow(/invalid sample rate/i);
  });

  it("handles empty blocks without allocating samples", () => {
    expect(resampleFloat32To16k(new Float32Array(), 48_000)).toHaveLength(0);
  });

  it("preserves sample phase across 44.1 kHz worklet boundaries", () => {
    const input = Float32Array.from({ length: 12_000 }, (_, index) => Math.sin(index / 37) * 0.7);
    const oneShot = new StreamingFloat32Resampler(44_100).process(input);
    const streaming = new StreamingFloat32Resampler(44_100);
    const chunks = [
      streaming.process(input.slice(0, 4_096)),
      streaming.process(input.slice(4_096, 8_192)),
      streaming.process(input.slice(8_192)),
    ];
    const combined = Float32Array.from(chunks.flatMap((chunk) => [...chunk]));
    expect(combined).toHaveLength(oneShot.length);
    combined.forEach((sample, index) => expect(sample).toBeCloseTo(oneShot[index], 6));
  });

  it("bridges an upsampled block boundary without dropping or duplicating samples", () => {
    const input = new Float32Array([0, 1, 0]);
    const oneShot = new StreamingFloat32Resampler(8_000).process(input);
    const streaming = new StreamingFloat32Resampler(8_000);
    const combined = [
      ...streaming.process(input.slice(0, 2)),
      ...streaming.process(input.slice(2)),
    ];
    expect(combined).toEqual([...oneShot]);
    expect(combined).toEqual([0, 0.5, 1, 0.5, 0]);
  });

  it("emits exactly one output sample per input sample at 16 kHz", () => {
    const input = new Float32Array(8_192).fill(0.25);
    const streaming = new StreamingFloat32Resampler(16_000);
    const combined = [
      ...streaming.process(input.slice(0, 4_096)),
      ...streaming.process(input.slice(4_096)),
    ];
    expect(combined).toHaveLength(input.length);
    expect(combined.every((sample) => sample === 0.25)).toBe(true);
  });
});
