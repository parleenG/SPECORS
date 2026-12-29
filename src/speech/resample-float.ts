const TARGET_SAMPLE_RATE = 16_000;

function finiteSample(value: number): number {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

/**
 * Stateful linear resampler for contiguous mono Float32 PCM blocks.
 * It carries fractional phase and the previous sample across block boundaries,
 * preventing clock drift and dropped/duplicated samples at AudioWorklet edges.
 */
export class StreamingFloat32Resampler {
  private readonly step: number;
  private nextPosition = 0;
  private previousSample: number | null = null;

  constructor(sourceRate: number) {
    if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
      throw new Error("The microphone returned an invalid sample rate.");
    }
    this.step = sourceRate / TARGET_SAMPLE_RATE;
  }

  process(input: Float32Array): Float32Array {
    if (input.length === 0) return new Float32Array();

    const output: number[] = [];
    let position = this.nextPosition;

    while (position < input.length) {
      let left: number;
      let right: number;
      let fraction: number;

      if (position < 0) {
        if (this.previousSample === null || position < -1) break;
        left = this.previousSample;
        right = finiteSample(input[0]);
        fraction = position + 1;
      } else {
        const leftIndex = Math.floor(position);
        fraction = position - leftIndex;
        if (fraction > 0 && leftIndex + 1 >= input.length) break;
        left = finiteSample(input[leftIndex]);
        right = fraction > 0 ? finiteSample(input[leftIndex + 1]) : left;
      }

      output.push(finiteSample(left * (1 - fraction) + right * fraction));
      position += this.step;
    }

    this.nextPosition = position - input.length;
    this.previousSample = finiteSample(input[input.length - 1]);
    return Float32Array.from(output);
  }
}

/** Stateless helper retained for isolated blocks and deterministic unit tests. */
export function resampleFloat32To16k(input: Float32Array, sourceRate: number): Float32Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
    throw new Error("The microphone returned an invalid sample rate.");
  }
  if (input.length === 0) return new Float32Array();
  const outputLength = Math.max(1, Math.floor(input.length * TARGET_SAMPLE_RATE / sourceRate));
  const output = new Float32Array(outputLength);
  const ratio = sourceRate / TARGET_SAMPLE_RATE;
  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const leftIndex = Math.min(Math.floor(position), input.length - 1);
    const rightIndex = Math.min(leftIndex + 1, input.length - 1);
    const fraction = position - Math.floor(position);
    const left = finiteSample(input[leftIndex]);
    const right = finiteSample(input[rightIndex]);
    output[index] = finiteSample(left * (1 - fraction) + right * fraction);
  }
  return output;
}
