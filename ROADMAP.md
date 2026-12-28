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
- [ ] Voice capture and transcription (implemented in PR #4; awaiting cross-platform CI and runtime verification).
- [x] Initial intent and requirement extraction.
- [x] Initial ambiguity and contradiction detection.
- [x] Structured prompt generation with source wording preserved.
- [ ] Model-assisted technical wording refinement and semantic redundancy removal.
- [x] Initial source-to-output fidelity validation and regression tests.
- [ ] Expanded adversarial evaluation and semantic provenance checks.

Exit criteria:
- Evaluation demonstrates no silent scope expansion.
- Explicit requirements are retained.
- Ambiguous requests are clarified instead of guessed.

## Phase 3 — Integration
**Status: Planned**

Deliverables:
- Curated application support list.
- Application-specific target and composer detection.
- Safe text insertion.
- Visible target confirmation and failure handling.
- User review before transfer and user-controlled submission.

Exit criteria:
- Every supported target passes repeatable insertion tests.
- Unsupported or uncertain targets fail safely.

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
