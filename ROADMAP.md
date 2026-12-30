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
- [x] Add a 17-case adversarial semantic-verification fixture corpus and harness covering faithful paraphrases, omissions, scope expansion, weakened constraints, removed exclusions, qualifier changes, contradictions, uncertainty, malformed verifier output, and a compromised-verifier false-acceptance case.
- [ ] Run the corpus against actual supported local models with human-reviewed ground truth; synthetic fixtures do not establish model accuracy or production false-acceptance rates.

Exit criteria:
- Evaluation demonstrates no silent scope expansion.
- Explicit requirements are retained.
- Ambiguous requests are clarified instead of guessed.

## Phase 3 — Integration
**Status: In progress**

Wake phrase:
- [x] Integrate an opt-in native sherpa-onnx keyword-spotting prototype; standby remains off by default.
- [x] Add a local model installer and native spotter lifecycle commands.
- [x] Replace deprecated ScriptProcessor capture with a bounded AudioWorklet pipeline and resample microphone frames to the native 16 kHz input rate.
- [x] Add bounded sequential frame delivery, microphone-track termination handling, and fail-closed cleanup.
- [ ] Prove the custom "Hey Spec" BPE keyword encoding with actual positive and negative audio fixtures.
- [ ] Measure false activations, missed detections, CPU, memory, and package-size impact.
- [ ] Complete model licensing/provenance review and cross-platform packaged runtime tests.
- [ ] Keep wake mode off by default until the validation gates in WAKE_PHRASE_DESIGN.md pass.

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
**Status: In progress**

Voice output:
- [x] Add native local Kokoro synthesis through sherpa-onnx 2.0.4 with the planned George speaker ID and bounded PCM WAV output.
- [x] Add a one-click model installer with pinned archive size/SHA-256, safe selective extraction, staging, and retained upstream LICENSE.
- [x] Route desktop voice feedback and the spoken insertion-approval question through native George when installed, retaining local system TTS as fallback.
- [x] Add typed VoiceDirector cues for ready, clarification, approval, insertion, copy, failure, and preview feedback, with duplicate suppression.
- [x] Cancel active/pending speech on session dismissal, microphone startup, and silent mode.
- [x] Add a bounded priority queue with safety-critical cue priority, duplicate suppression, and cancellation of stale queued announcements.
- [ ] Complete the conversational state machine and voice-driven barge-in.
- [ ] Implement voice-driven barge-in during TTS without self-transcription or microphone contention.
- [ ] Complete model-license review and verify the pinned digest against an upstream-published checksum/signature.
- [ ] Run native synthesis and audible voice identity tests offline on Windows, macOS, and Linux.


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
