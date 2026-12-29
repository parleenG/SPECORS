import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transformPrompt, tokenCoverage } from "../src/intelligence/deterministicTransform.mjs";

const cases = JSON.parse(
  await readFile(new URL("./fixtures/transformation-cases.json", import.meta.url), "utf8")
);

test("the quality corpus contains exactly 20 distinct realistic cases", () => {
  assert.equal(cases.length, 20);
  assert.equal(new Set(cases.map(({ id }) => id)).size, 20);
  assert.ok(cases.every(({ input }) => typeof input === "string" && input.trim()));
});

test("every case produces a non-empty, lossless formatted request", () => {
  for (const item of cases) {
    const output = transformPrompt(item.input);
    assert.ok(output.startsWith("Request\\n"), `case ${item.id}: missing request heading`);
    assert.equal(tokenCoverage(item.input, output), 1, `case ${item.id}: token loss`);
    assert.equal(output.slice("Request\\n".length), item.input.replace(/\\s+/g, " ").trim());
  }
});

test("normalizes whitespace without changing token order or multiplicity", () => {
  const input = "  Build\\n\\t a   page  ";
  const output = transformPrompt(input);
  assert.equal(output, "Request\\nBuild a page");
  assert.equal(tokenCoverage(input, output), 1);
});

test("rejects invalid and empty input rather than fabricating a prompt", () => {
  assert.throws(() => transformPrompt("   "), /must not be empty/);
  assert.throws(() => transformPrompt(null), /must be a string/);
});

test("does not append technologies, acceptance criteria, or implementation choices", () => {
  const input = "make a dashboard for my app";
  const output = transformPrompt(input);
  assert.equal(output, "Request\\nmake a dashboard for my app");
  assert.equal(tokenCoverage(input, output), 1);
});
