# Phase 2 — Intent Intelligence Engine

## Current implementation

The first Phase 2 slice is a local, deterministic request-analysis pipeline. It does not call a model, upload prompt text, or claim to perform semantic rewriting.

Pipeline:

1. Preserve the original input exactly for recovery.
2. Normalize whitespace for analysis while retaining the original.
3. Split the request into source clauses.
4. Classify clauses as goal, requirement, constraint, exclusion, or supplied context.
5. Remove exact duplicate clauses from the structured view and report the duplicate count.
6. Detect a small set of high-confidence ambiguity and contradiction patterns.
7. Structure the clauses into a readable prompt without rewriting their meaning.
8. Validate that every output requirement maps verbatim to a source requirement.
9. Allow copying only when the request is actionable and the fidelity check passes.

## Non-negotiable behavior

- The user's original request remains the source of truth.
- The current local pipeline does not invent features, technologies, acceptance criteria, or implementation decisions.
- Uncertain requests are flagged for clarification rather than guessed.
- Prompt content stays on-device in this implementation.
- Copying is an explicit user action; SPECORS does not submit prompts to coding tools.
- A fidelity failure blocks the copy action.

## Known limitations

- The parser is intentionally conservative and rule-based. It is not a language model and does not yet translate rough language into rich technical implementation plans.
- Ambiguity detection currently covers a narrow set of patterns. It is not a proof that a request is unambiguous.
- Exact duplicate removal is safe; semantic duplicate detection is not yet implemented.
- Voice capture and transcription are not part of this slice.
- No external model/provider integration is configured.

## Next Phase 2 work

- Add a typed, provider-independent refinement interface with explicit local/cloud processing modes.
- Require provider-specific cloud consent before invoking any cloud provider; this is enforced in the orchestration boundary.
- Require every output sentence to map to exactly one source requirement ID and match its source wording exactly.
- Reject missing requirements, duplicated provenance, unsupported additions, and requests that still need clarification.
- Keep semantic paraphrasing disabled until a separate semantic verifier is available and tested.
- Add adversarial regression cases for omissions, scope expansion, provider-consent mismatch, and ambiguous requests.

## Verification

Run:

```bash
npm run check
npm test
npm run build
```

The desktop CI workflow runs typechecking, the intelligence regression suite, and platform builds.
