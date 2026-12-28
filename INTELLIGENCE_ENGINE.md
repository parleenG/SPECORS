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

- Add a typed refinement-provider interface with explicit local/cloud processing modes.
- Add user-visible disclosure and consent before any external inference.
- Build a requirement-level provenance map for every refined sentence.
- Add adversarial regression cases for omissions, scope expansion, contradictory constraints, and ambiguous references.
- Evaluate optional local inference only after the deterministic safeguards are established.

## Verification

Run:

```bash
npm run check
npm test
npm run build
```

The desktop CI workflow runs typechecking, the intelligence regression suite, and platform builds.
