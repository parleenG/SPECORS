/**
 * Lossless deterministic baseline for the SPECORS transformation quality spike.
 * This intentionally formats input only; it does not infer requirements,
 * select technologies, or resolve ambiguity.
 */
export function transformPrompt(input) {
  if (typeof input !== "string") {
    throw new TypeError("Prompt input must be a string.");
  }

  const normalized = input.replace(/\\s+/g, " ").trim();
  if (!normalized) {
    throw new Error("Prompt input must not be empty.");
  }

  return `Request\n${normalized}`;
}

export function tokenCoverage(input, output) {
  const tokens = (value) =>
    value.toLocaleLowerCase().match(/[\\p{L}\\p{N}_'-]+/gu) ?? [];
  const source = tokens(input);
  const result = tokens(output.replace(/^Request\\s*/u, ""));
  if (source.length === 0) return 1;

  const remaining = [...result];
  let retained = 0;
  for (const token of source) {
    const index = remaining.indexOf(token);
    if (index >= 0) {
      retained += 1;
      remaining.splice(index, 1);
    }
  }
  return retained / source.length;
}
