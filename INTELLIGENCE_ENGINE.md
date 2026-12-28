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
- Voice capture is now an optional local slice: the user explicitly downloads a SHA-256-verified multilingual Whisper tiny model, grants microphone permission, and starts each recording. Audio is resampled to 16 kHz mono PCM and transcribed on-device; no recording is uploaded. Captures are capped at 45 seconds.
- The small Whisper model is a privacy- and storage-conscious baseline, not a promise of high accuracy in every language or acoustic environment. Transcripts must be reviewed by the user.
- No external model/provider integration is configured.

## Additional Phase 2 implementation

- A provider-independent refinement interface separates local and cloud processing modes.
- Cloud providers are blocked unless the caller supplies provider-specific consent with a disclosure version and timestamp.
- Every output sentence must map to exactly one source requirement ID and match its source wording exactly. Semantic paraphrasing remains disabled until a separate verifier is available and tested.
- Missing requirements, duplicate provenance, unsupported additions, malformed provider output, and requests needing clarification are rejected.
- Ambiguous pronouns are resolved only when exactly one earlier concrete requirement provides context; zero or multiple possible antecedents trigger clarification.
- Regression tests cover provider consent, malformed output, provenance tampering, omissions, scope expansion, and pronoun ambiguity.

## Next Phase 2 work

- Validate local speech capture and Whisper builds across Windows, macOS, and Linux.
- Add adversarial evaluation beyond the current targeted regression suite.
- Design semantic rewriting only after an explicit provider choice and a trustworthy semantic verifier exist.

## Verification

Run:

```bash
npm run check
npm test
npm run build
```

The desktop CI workflow runs typechecking, the intelligence regression suite, and platform builds.
