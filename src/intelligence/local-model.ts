import { LlamaCrabTauri } from "@llama-crab/tauri";
import type { IntentAnalysis } from "./engine";

export interface LocalRefinementSentence {
  text: string;
  sourceRequirementIds: string[];
}

export interface LocalRefinementSuggestion {
  prompt: string;
  sentences: LocalRefinementSentence[];
  sourceOriginal: string;
}

const MODEL_ID = "specors-qwen3-1.7b";
const MAX_OUTPUT_CHARS = 12_000;

const responseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sentences"],
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "sourceRequirementIds"],
        properties: {
          text: { type: "string" },
          sourceRequirementIds: {
            type: "array",
            items: { type: "string" }
          }
        }
      }
    }
  }
};

let client: LlamaCrabTauri | null = null;
let loadPromise: Promise<void> | null = null;

function getClient(): LlamaCrabTauri {
  client ??= new LlamaCrabTauri();
  return client;
}

export async function ensureLocalSemanticModelLoaded(modelPath: string): Promise<void> {
  if (!modelPath.trim()) throw new Error("The local prompt model path is unavailable.");
  if (loadPromise) return loadPromise;

  const runtime = getClient();
  loadPromise = (async () => {
    const loaded = await runtime.models.list();
    if (loaded.data.some((model) => model.id === MODEL_ID)) return;

    const threads = Math.min(Math.max(navigator.hardwareConcurrency || 4, 2), 8);
    await runtime.models.load({
      model: MODEL_ID,
      path: modelPath,
      kind: "chat",
      mobile_preset: "low-ram",
      n_ctx: 3072,
      n_batch: 128,
      n_ubatch: 64,
      n_threads: threads,
      n_gpu_layers: 0,
      use_mmap: true
    });
  })();

  try {
    await loadPromise;
  } catch (error) {
    loadPromise = null;
    throw error;
  }
}

function protectedTokens(text: string): string[] {
  const patterns = [
    /https?:\/\/[^\s)]+/gi,
    /`[^`]+`/g,
    /"[^"]+"/g,
    /'[^']+'/g,
    /\b\d+(?:\.\d+)?(?:%|px|ms|s|kb|mb|gb)?\b/gi,
    /\b(?:not|don't|dont|never|without|exclude|avoid|only|exactly|at least|at most)\b/gi,
    /\b[A-Z]{2,}\b/g,
    /\b(?:React|TypeScript|JavaScript|Node\.js|Next\.js|Tauri|Rust|Python|GitHub|GitLab|PostgreSQL|SQLite|Supabase|Vite|Vitest|Whisper|Qwen|Claude|OpenAI|Gemini|Groq|Cursor|Windsurf)\b/gi,
    /\b[A-Za-z0-9_-]+\.(?:ts|tsx|js|jsx|rs|py|json|yaml|yml|md|css|html)\b/gi
  ];
  const firstWord = text.trim().match(/^[A-Za-z][A-Za-z0-9]*/)?.[0]?.toLocaleLowerCase();
  const capitalizedTerms = (text.match(/\b[A-Z][A-Za-z0-9]+\b/g) ?? [])
    .filter((token) => token.toLocaleLowerCase() !== firstWord);
  return [
    ...patterns.flatMap((pattern) => text.match(pattern) ?? []),
    ...capitalizedTerms
  ]
    .map((token) => token.toLocaleLowerCase())
    .filter((token, index, values) => values.indexOf(token) === index);
}

export function validateLocalRefinementSuggestion(
  analysis: IntentAnalysis,
  value: unknown
): LocalRefinementSentence[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as { sentences?: unknown }).sentences)) {
    throw new Error("The local model returned an invalid response. The original wording has been kept.");
  }

  const sentences = (value as { sentences: unknown[] }).sentences;
  if (sentences.length !== analysis.requirements.length) {
    throw new Error("The local model did not preserve every source requirement. The original wording has been kept.");
  }

  const sourceById = new Map(analysis.requirements.map((item) => [item.id, item]));
  const represented = new Set<string>();
  const normalizedOutput: LocalRefinementSentence[] = [];

  for (const item of sentences) {
    if (!item || typeof item !== "object") {
      throw new Error("The local model returned a malformed requirement. The original wording has been kept.");
    }
    const sentence = item as Partial<LocalRefinementSentence>;
    if (
      typeof sentence.text !== "string" ||
      !sentence.text.trim() ||
      sentence.text.length > 2_000 ||
      !Array.isArray(sentence.sourceRequirementIds) ||
      sentence.sourceRequirementIds.length !== 1 ||
      typeof sentence.sourceRequirementIds[0] !== "string"
    ) {
      throw new Error("The local model returned an invalid requirement mapping. The original wording has been kept.");
    }

    const sourceId = sentence.sourceRequirementIds[0];
    const source = sourceById.get(sourceId);
    if (!source || represented.has(sourceId)) {
      throw new Error("The local model returned missing or duplicate source provenance. The original wording has been kept.");
    }

    const sourceProtected = protectedTokens(source.text);
    const outputProtected = protectedTokens(sentence.text);
    const outputSet = new Set(outputProtected);
    const missingProtected = sourceProtected.filter((token) => !outputSet.has(token));
    const sourceSet = new Set(sourceProtected);
    const addedProtected = outputProtected.filter((token) => !sourceSet.has(token));
    if (missingProtected.length > 0 || addedProtected.length > 0) {
      throw new Error("The suggested wording changed a protected number, identifier, quoted value, or constraint. The original wording has been kept.");
    }

    represented.add(sourceId);
    normalizedOutput.push({
      text: sentence.text.trim(),
      sourceRequirementIds: [sourceId]
    });
  }

  if (represented.size !== analysis.requirements.length) {
    throw new Error("The local model omitted a source requirement. The original wording has been kept.");
  }

  return normalizedOutput.sort((left, right) => {
    const leftIndex = sourceById.get(left.sourceRequirementIds[0])?.sourceIndex ?? 0;
    const rightIndex = sourceById.get(right.sourceRequirementIds[0])?.sourceIndex ?? 0;
    return leftIndex - rightIndex;
  });
}

function formatSuggestion(analysis: IntentAnalysis, sentences: LocalRefinementSentence[]): string {
  const sourceById = new Map(analysis.requirements.map((item) => [item.id, item]));
  const lines = [
    "Please implement the request below. It is a wording-only refinement of the user's source request.",
    "",
    ...sentences.map((sentence) => {
      const source = sourceById.get(sentence.sourceRequirementIds[0]);
      const label = source?.kind === "goal" ? "Goal" : source?.kind === "constraint" || source?.kind === "exclusion" ? "Constraint / exclusion" : source?.kind === "context" ? "Context" : "Requirement";
      return `- [${label}] ${sentence.text}`;
    }),
    "",
    "Do not add scope, assumptions, technologies, or acceptance criteria that are not stated in the source request."
  ];
  return lines.join("\n");
}

/**
 * Runs an optional, fully local wording suggestion. The result is a proposal
 * for the user to review, never a verified replacement for the source request.
 */
export async function generateLocalRefinementSuggestion(
  analysis: IntentAnalysis,
  modelPath: string
): Promise<LocalRefinementSuggestion> {
  if (!analysis.isActionable || analysis.requirements.length === 0) {
    throw new Error("Resolve the request's clarification before local refinement.");
  }

  await ensureLocalSemanticModelLoaded(modelPath);
  const response = await getClient().chat.completions.create({
    model: MODEL_ID,
    messages: [
      {
        role: "developer",
        content: [
          "You are SPECORS, a conservative software-request wording editor.",
          "Improve expression only. Do not change the user's intention or scope.",
          "Do not add features, implementation choices, technologies, dependencies, tests, architecture, acceptance criteria, or assumptions.",
          "Preserve every requirement, exclusion, constraint, quantity, named entity, version, file path, identifier, and negation.",
          "Return exactly one sentence for each supplied source requirement, in source order.",
          "Each sentence must cite exactly its original source requirement ID.",
          "If a sentence cannot be safely improved, copy its source wording exactly.",
          "Do not merge requirements and do not omit context."
        ].join(" ")
      },
      {
        role: "user",
        content: JSON.stringify({
          sourceRequest: analysis.original,
          requirements: analysis.requirements.map(({ id, text, kind }) => ({ id, text, kind }))
        })
      }
    ],
    max_tokens: 1_200,
    temperature: 0.1,
    top_p: 0.85,
    llama_crab: { template: "chatml" },
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "specors_refinement",
        strict: true,
        schema: responseSchema
      }
    }
  });

  const raw = response.choices[0]?.message.content;
  if (typeof raw !== "string" || raw.length > MAX_OUTPUT_CHARS) {
    throw new Error("The local model returned an empty or oversized suggestion. The original wording has been kept.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("The local model response was not valid structured data. The original wording has been kept.");
  }

  const sentences = validateLocalRefinementSuggestion(analysis, parsed);
  return {
    prompt: formatSuggestion(analysis, sentences),
    sentences,
    sourceOriginal: analysis.original
  };
}
