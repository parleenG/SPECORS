import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  list: vi.fn(),
  load: vi.fn(),
  create: vi.fn()
}));

vi.mock("@llama-crab/tauri", () => ({
  LlamaCrabTauri: class {
    models = { list: runtime.list, load: runtime.load };
    chat = { completions: { create: runtime.create } };
  }
}));

import { analyzeIntent } from "./engine";
import { generateLocalRefinementSuggestion } from "./local-model";

beforeEach(() => {
  runtime.list.mockResolvedValue({ object: "list", data: [] });
  runtime.load.mockResolvedValue({ id: "specors-qwen3-1.7b" });
  runtime.create.mockResolvedValue({
    choices: [{
      message: {
        content: JSON.stringify({
          sentences: [
            { text: "Build a React dashboard containing 3 pages.", sourceRequirementIds: ["R1"] }
          ]
        })
      }
    }]
  });
  vi.stubGlobal("navigator", { hardwareConcurrency: 4 });
});

describe("local semantic model adapter", () => {
  it("loads the model locally and returns a source-mapped review suggestion", async () => {
    const analysis = analyzeIntent("Create a React dashboard with 3 pages.");
    const suggestion = await generateLocalRefinementSuggestion(analysis, "/local/models/qwen.gguf");

    expect(runtime.load).toHaveBeenCalledWith(expect.objectContaining({
      model: "specors-qwen3-1.7b",
      path: "/local/models/qwen.gguf",
      kind: "chat",
      mobile_preset: "low-ram",
      n_ctx: 3072,
      n_gpu_layers: 0
    }));
    expect(runtime.create).toHaveBeenCalledOnce();
    expect(suggestion.sourceOriginal).toBe(analysis.original);
    expect(suggestion.sentences[0].sourceRequirementIds).toEqual(["R1"]);
    expect(suggestion.prompt).toContain("Build a React dashboard containing 3 pages.");
  });
});
