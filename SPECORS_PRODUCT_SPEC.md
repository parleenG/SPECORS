# SPECORS Product and Engineering Specification

## Product promise

SPECORS is a local-first desktop voice and typing companion that turns a user's rough natural-language request into a clear, technically expressed prompt for the AI coding application the user has chosen.

**The user owns the idea. SPECORS only engineers its expression.**

SPECORS optimizes expression, not intention. It must never silently expand scope, invent requirements, select unrequested technologies, or make assumptions on the user's behalf.

## Primary interaction

1. The user activates SPECORS with the configurable global shortcut or the optional wake phrase **"Hey Spec"**.
2. After activation, microphone capture starts automatically when microphone permission and the local speech model are ready. No push-to-talk action is required.
3. The compact always-on-top overlay appears and shows an unmistakable listening indicator and live transcription.
4. A pause of about one second is treated as a possible end of the current spoken request, not as permission to stop the session. SPECORS prepares the current draft and asks for handoff approval. If the user says "Yes, you can", SPECORS proceeds with insertion. If the user says "No", "Wait", "Not yet", or resumes speaking, it returns to listening and incorporates the additional speech. The session remains available until the user dismisses or cancels it; silence alone never deactivates SPECORS.
5. Local speech recognition produces the source transcript.
6. A local language model converts the transcript into concise software-engineering language while preserving every expressed requirement, exclusion, constraint, and intended outcome.
7. If a material ambiguity exists, SPECORS asks a short clarification. It must not guess.
8. The user reviews the final prompt.
9. SPECORS attempts target-agnostic insertion into the previously focused application's active composer. It must never submit or press Send.
10. If insertion is unavailable or unreliable, SPECORS speaks a short explanation using its own local text-to-speech voice and presents the prompt with a Copy action. The user can paste it manually.

Typed input follows the same intent-preservation, review, and handoff rules.

## Activation and overlay

- Global shortcut currently uses Ctrl/Cmd + Shift + Space and works independently of wake-word mode. Runtime customization is not implemented yet.
- "Hey Spec" is an optional local wake phrase. Wake-word detection must not stream audio to a cloud service.
- Wake-word standby must have a visible, accessible microphone status and a clear off switch. Wake-word detection is not implemented yet.
- Global shortcut activation shows the main desktop window and begins capture automatically when microphone permission and the local speech model are ready. The compact native overlay remains future work.
- Overlay states: standby, activating, listening, transcribing, engineering, clarification, review, inserting, fallback, error.
- The overlay can expand into the full SPECORS workspace.
- The overlay must be non-modal, draggable, keyboard accessible, and always-on-top while active.
- Microphone permission or model-not-ready errors must explain the next action without pretending to be listening.

## Local intelligence and fidelity

- Speech recognition, semantic prompt engineering, wake-word detection, and text-to-speech run locally.
- Model downloads and application updates may use the internet; user audio and prompt content remain local by default.
- The local engineering model must preserve source meaning and may only improve expression, organization, terminology, and clarity.
- It must not add features, acceptance criteria, architecture, implementation choices, dependencies, constraints, or assumptions not explicitly stated by the user.
- Every output section should retain source-span provenance so omissions and unsupported additions can be audited.
- A fidelity validator must reject unsupported additions and identify omitted source requirements.
- If semantic equivalence cannot be established with sufficient confidence, retain source wording or ask a clarification.
- A deterministic parser may assist with structure and validation, but must not be represented as a semantic rewriting model.

## Universal handoff

SPECORS is not limited to an allowlist of coding apps and must not require a separate official integration for every destination.

- Use native desktop accessibility and input automation where the operating system and target app permit it.
- Preserve the previously focused target and restore it safely before insertion.
- Detect whether a suitable editable composer is available before attempting insertion.
- Insertion is a text-only operation. Never click Send, press Enter to submit, execute code, or trigger actions in the destination.
- Report unsupported or uncertain insertion honestly.
- The universal fallback is the standalone SPECORS prompt review with a one-action Copy control and spoken guidance from SPECORS's own local voice.
- Clipboard use may be internal to automated insertion, but manual copy/paste is required only in fallback mode.

## Local voice

- Wake-word detection: local and optional.
- Speech recognition: local, multilingual where supported, with chunked long-session processing.
- Turn boundary: local voice-activity detection may identify approximately one second of silence as a candidate pause. This triggers prompt preparation and a spoken/visible permission request; it must not deactivate the overall SPECORS session. A negative, ambiguous, or interrupted answer returns to listening.
- Text-to-speech: native local Kokoro synthesis can use the George (bm_george) voice after the user explicitly installs the model. An installed local system voice remains the fallback.
- Voice output has local speed, volume, voice and silent-mode preferences; native George is currently the single bundled-model speaker.
- Spoken status should be concise. Playback can be cancelled on dismissal, new capture and silent mode; voice-driven barge-in is not implemented.
- The application must never imply that it is listening when the microphone is not active.

## Privacy and user control

- No account or subscription is required for core local operation.
- No cloud speech or prompt-processing provider is used by default.
- Explicitly disclose model downloads and storage use.
- User can disable wake-word standby and revoke microphone permission.
- User can inspect, edit, copy, cancel, and discard every prompt.
- SPECORS never sends a prompt automatically.

## Engineering workstreams

1. **Desktop foundation:** Tauri app, polished workspace, settings, global shortcut, window lifecycle.
2. **Voice capture:** microphone lifecycle, audio worklet, voice activity detection, chunked streaming transcription, device/language settings.
3. **Wake phrase:** local "Hey Spec" detector, false-activation handling, standby controls.
4. **Local prompt intelligence:** downloadable local semantic model, structured output, source provenance, fidelity and ambiguity checks.
5. **Overlay:** compact always-on-top window, state synchronization, accessibility, focus restoration.
6. **Universal insertion:** OS-specific adapters behind one capability interface, editable-field detection, safe insertion, unsupported-target fallback.
7. **SPECORS voice:** local TTS, interruptible status speech, voice preferences.
8. **Quality and release:** cross-platform CI, permission tests, hardware profiling, multilingual test corpus, accessibility, packaging and signed release pipeline.

## Acceptance criteria

- No arbitrary fixed 45-second user-visible recording cutoff; long requests are segmented and processed without losing order.
- Wake phrase and shortcut both activate the same voice session flow.
- Activation starts listening automatically when permissions and local models are ready.
- A short pause triggers a confirmation request, not session shutdown. The user can say yes to approve, or no/wait to resume speaking. Unclear responses must never be treated as approval.
- The overlay visibly reflects actual microphone and processing state.
- Prompt rewriting improves engineering expression without introducing unsupported scope.
- Ambiguous requests trigger concise clarification instead of guessing.
- Supported targets receive inserted text but never an automatic submission.
- Unsupported targets receive a spoken explanation and a copyable standalone prompt.
- All core audio and prompt processing works offline after model installation.
- CI and real desktop runtime tests cover Windows, macOS, and Linux before a production-ready claim.

## Current implementation boundary (2026-12-29)

Implemented on the current development branch:
- Tauri 2 desktop shell with React, TypeScript, Vite, a main workspace, and a dedicated compact non-focusable overlay window.
- Global shortcut activation captures the external foreground-window identity before showing the overlay and starts local microphone capture when the Whisper model and microphone permission are available.
- AudioWorklet-based microphone capture, 30-second source segments, serialized local Whisper transcription, bounded local disk spooling, and backpressure that pauses capture while transcription catches up.
- Local pause detection that triggers request preparation and a spoken approval step. A decline or unclear response returns to listening; the overall session can be dismissed independently.
- Explicit spoken approval before the initial Enigo-based native text insertion path. The captured application/process/window identity is revalidated immediately before typing. SPECORS never presses Enter or triggers Send.
- A manual copy fallback when there is no detected target or native insertion is unavailable.
- Deterministic intent extraction and source-faithful prompt structuring.
- An optional two-pass local semantic refinement bridge is integrated: an engineering model proposes requirement-linked wording and a separately configured verifier model must approve it. The bridge accepts only loopback HTTP endpoints and falls back to deterministic source wording on errors, malformed output, missing provenance, or verifier uncertainty. A first-party model installer/manager and real inference-server compatibility validation are not yet implemented.

Known release gates:
- The current target snapshot verifies the external application/window, not the destination application's internal editable composer. The user must focus the intended prompt field before activation. Composer-level accessibility detection and reliable focus restoration are not implemented.
- Enigo insertion, overlay non-focus behavior, background microphone continuity, permissions, cancellation, and clipboard fallback still require real desktop runtime tests on Windows, macOS, and Linux. Linux Wayland is not a universal supported target.
- Wake phrase detection is integrated only as an opt-in prototype; the custom "Hey Spec" BPE token sequence and acoustic false-activation/miss rates are not validated. Keep it off by default.
- Native Kokoro TTS and its installer are integrated, but packaged offline playback and audible speaker identity are not validated. The model digest is a locally measured integrity pin, not an upstream-signed checksum.
- First-party semantic model installation/lifecycle management, configurable shortcut UI, and a complete capability-reporting system are not implemented. Optional semantic refinement requires a user-installed compatible local inference server and two distinct model IDs.
- Voice-driven barge-in, a bounded priority queue, and a complete VoiceDirector state machine remain incomplete.
- CI passing is necessary but does not replace real application-level runtime validation.

Do not describe the current branch as production-ready until all acceptance criteria above have been met and the cross-platform runtime release gates have been signed off.
