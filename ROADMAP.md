# SPECORS — Development Roadmap

The roadmap is deliberately narrow. Each phase must satisfy its exit criteria before scope expands.

## Phase 1 — Foundation
**Status: Complete**

Deliverables:
- Public repository and core documentation.
- Product vision and non-negotiable intent-preservation rules.
- MVP scope and explicit exclusions.
- High-level architecture and trust boundaries.
- Tauri 2 + React + TypeScript + Vite + Rust foundation selected.
- Desktop shell prototype with a compact floating-window configuration.
- Global activation shortcut.
- Typed draft input and explicit clipboard handoff.
- Cross-platform CI build validation for Windows, macOS, and Linux.
- Technology decisions and integration limitations documented.

Phase 1 boundary:
- The shell and transfer mechanism are foundation-level prototypes.
- Prompt intelligence, voice input, target-specific composer detection, and direct insertion are not claimed as complete.

## Phase 2 — Intelligence
**Status: In progress**

Deliverables:
- [x] Local typed-input analysis pipeline.
- [x] Local microphone capture, chunked Whisper transcription, and bounded audio buffering (cross-platform desktop runtime verification remains open).
- [x] Initial intent and requirement extraction.
- [x] Initial ambiguity and contradiction detection.
- [x] Structured prompt generation with source wording preserved.
- [x] Optional local two-pass semantic refinement bridge with source requirement provenance, distinct configured engineer/verifier model IDs, strict JSON validation, and deterministic fallback.
- [ ] First-party local model installation, lifecycle management, and hardware-aware model selection.
- [ ] Runtime validation against supported local inference servers and representative semantic models.
- [x] Initial source-to-output fidelity validation and regression tests.
- [x] Adversarial regression coverage for omitted, duplicated, unknown, and unsupported output requirements.
- [x] Semantic-engine regression coverage for provenance completeness, verifier rejection, same-model configuration, non-loopback endpoint rejection, and deterministic fallback.
- [x] Model-assisted paraphrase path is gated by a separate configured local verifier model; uncertain, malformed, incomplete, or rejected outputs fall back to source wording.
- [ ] Independent benchmark evaluation of verifier false-acceptance, omission, contradiction, and scope-expansion rates. A second model pass is not a formal semantic proof.

Exit criteria:
- Evaluation demonstrates no silent scope expansion.
- Explicit requirements are retained.
- Ambiguous requests are clarified instead of guessed.

## Phase 3 — Integration
**Status: In progress**

Deliverables:
- [ ] Curated application support list and capability matrix.
- [ ] Application-specific editable-composer detection and focus restoration.
- [x] Initial Enigo text insertion adapter, gated by explicit approval and foreground application/process/window revalidation.
- [x] Visible target confirmation and fail-closed handling when target identity is missing or changes.
- [x] Prompt review before transfer; SPECORS never submits or presses Send.
- [ ] Per-platform accessibility adapters and repeatable composer-level verification.

Exit criteria:
- Every explicitly supported target passes repeatable composer-focus and insertion tests.
- Unsupported or uncertain targets fail safely and provide the manual copy fallback.
- Windows, macOS, and Linux desktop runtime checks pass; Linux Wayland compatibility is documented separately.

## Phase 4 — Polish
**Status: Planned**

Deliverables:
- Cross-platform reliability.
- Accessibility and keyboard navigation.
- Privacy and security review.
- Performance and resource-use checks.
- Error recovery and compatibility testing.
- Onboarding and support documentation.

Exit criteria:
- Release candidate meets documented acceptance criteria.

## Phase 5 — Release
**Status: Planned**

Deliverables:
- Public distribution packages.
- Installation and update guidance.
- Compatibility matrix.
- Privacy and licensing disclosures.
- Feedback and issue-reporting process.

Exit criteria:
- Users can install, understand, and operate the product without hidden paid requirements.

## Change control

Any proposed feature must be checked against the product vision and MVP exclusions. A feature that changes the user's intended scope, automates submission, or turns SPECORS into an autonomous coding agent requires an explicit product decision; it must not enter the roadmap by assumption.
