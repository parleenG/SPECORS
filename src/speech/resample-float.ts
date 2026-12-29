const TARGET_SAMPLE_RATE = 16_000;

/**
 * Convert one finite mono Float32 PCM block to the KWS runtime's fixed
 * 16 kHz sample rate. The caller should concatenate returned blocks before
 * feeding the spotter; per-block interpolation is intentionally bounded.
 */
export function resampleFloat32To16k(input: Float32Array, sourceRate: number): Float32Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
    throw new Error("The microphone returned an invalid sample rate.");
  }
  if (input.length === 0) return new Float32Array();
  if (sourceRate === TARGET_SAMPLE_RATE) {
    const copy = new Float32Array(input.length);
    for (let index = 0; index < input.length; index += 1) {
      const value = Number.isFinite(input[index]) ? input[index] : 0;
      copy[index] = Math.max(-1, Math.min(1, value));
    }
    return copy;
  }

  const outputLength = Math.max(1, Math.floor(input.length * TARGET_SAMPLE_RATE / sourceRate));
  const output = new Float32Array(outputLength);
  const ratio = sourceRate / TARGET_SAMPLE_RATE;

  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const left = Math.min(Math.floor(position), input.length - 1);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - Math.floor(position);
    const leftValue = Number.isFinite(input[left]) ? input[left] : 0;
    const rightValue = Number.isFinite(input[right]) ? input[right] : 0;
    const value = leftValue * (1 - fraction) + rightValue * fraction;
    output[index] = Math.max(-1, Math.min(1, value));
  }
  return output;
}
