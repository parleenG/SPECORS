# SPECORS

**Turn natural language into precise instructions for vibe-coding tools — then hand off only what you approve.**

SPECORS is a desktop-first input companion. It accepts typed or spoken requests, preserves the user's intent, structures the request into clear engineering instructions, and lets the user review the result before inserting it into an available target composer or copying it as a universal fallback.

> **The platform optimizes expression, not intention.**

## Core principles

- Preserve the user's intent exactly.
- Never silently invent features, requirements, integrations, architecture, or scope.
- Remove redundant wording only when meaning is preserved.
- Translate into technical language only where meaning is preserved.
- Ask concise questions when ambiguity prevents faithful translation.
- Keep the user in control of review and submission.

## Product flow

1. The user types or speaks a request.
2. SPECORS interprets and structures it.
3. It checks for ambiguity and scope drift.
4. The user reviews and edits the result.
5. SPECORS inserts the approved prompt into the focused app when supported; otherwise the user copies it from the standalone workspace.

## Foundation technology

- Tauri 2
- React + TypeScript
- Vite
- Rust
- Tauri global-shortcut, clipboard-manager, and positioner plugins
- Enigo native text input for Windows, macOS, and Linux/X11; Linux Wayland input remains experimental and is not enabled as a universal capability
- whisper.cpp through whisper-rs for optional offline speech transcription

See TECH_STACK.md, DESKTOP_SPIKE.md, and INTELLIGENCE_ENGINE.md for decisions and validation boundaries. See PRIVACY.md for the implementation-level data-flow notes and RELEASE_ACCEPTANCE.md for the isolated Android preview and desktop acceptance checklist. For local semantic refinement setup and trust boundaries, see LOCAL_SEMANTIC_ENGINE.md. The synthetic adversarial verifier policy corpus is documented in SEMANTIC_EVALUATION.md; it intentionally exposes that a compromised verifier can falsely approve an unsafe rewrite.

## Preview the interface on Android without changing your working copy

The browser preview is intended for checking responsive layout and the typed prompt-review flow. It does not run Tauri-native microphone capture, global shortcuts, model installation, native overlay behaviour, or cross-application text insertion. Clone the release-candidate branch into a temporary directory rather than opening your existing development workspace. Follow the exact steps in [RELEASE_ACCEPTANCE.md](./RELEASE_ACCEPTANCE.md).

## Run the desktop prototype

Prerequisites: Node.js 22+, current stable Rust, CMake, and the Tauri platform prerequisites. Windows builds also require LLVM/Clang for the local speech engine.

~~~bash
npm install
npm run tauri dev
~~~

Build a desktop bundle:

~~~bash
npm run tauri build
~~~

Run frontend checks and regression tests:

~~~bash
npm run check
npm test
~~~

## Current capabilities

- First-launch welcome and preferred-editor setup.
- Typed request analysis and structured prompt review.
- Local, deterministic intent extraction with conservative ambiguity checks.
- Optional two-pass semantic refinement through a user-configured local OpenAI-compatible model server. The engineering model produces requirement-linked wording; a separately configured verifier model must approve semantic equivalence before any paraphrase is accepted. The endpoint is restricted to loopback HTTP. Any model error, malformed response, missing provenance, verifier uncertainty, or rejected change falls back to deterministic source wording.
- User-approved native text insertion into the previously focused external window, with a fresh application/process/window identity check immediately before typing. The user must select the prompt composer before activation; composer-level accessibility detection is not yet implemented. If the target is missing, changed, or native input is unavailable, SPECORS fails closed and offers the approved clipboard fallback. SPECORS never submits prompts for the user.
- Optional offline voice transcription. The user chooses when to download the approximately 78 MB multilingual Whisper tiny model; once installed and microphone permission is granted, the global activation shortcut starts capture automatically. The model download is SHA-256 verified; audio is processed locally and is not uploaded. Longer recordings are split into 30-second transcription segments, queued sequentially, and temporarily spooled in the app's local cache with per-segment and total-pending size limits. There is no fixed 45-second session timer.
- Optional dedicated offline voice output. In Preferences, the user can install the Kokoro English model (approximately 320 MB) and use the native George (`bm_george`) voice for short status, clarification, and insertion-approval messages. The model is downloaded only after explicit user action, checked against a pinned SHA-256 and byte length, and stored locally with its upstream LICENSE. Speech is synthesized on-device; an installed local system voice remains the fallback.

The local speech model is deliberately small. Recognition quality varies by language, accent, microphone, and background noise; users should review the transcript before preparing a prompt.

## Not yet implemented

- Automatic local semantic-model installation and lifecycle management. The semantic bridge and two-pass verification pipeline are implemented, but users must currently install/start a compatible local model server and configure two model IDs in Preferences. No model is bundled or downloaded by SPECORS yet.
- Active coding-app detection.
- Target-agnostic composer-level detection and automatic focus restoration. The current native handoff types only into the still-focused, identity-verified window; it does not inspect the target application's internal editor field.
- Fully verified overlay focus behavior on Windows, macOS, and Linux; the current branch includes a dedicated compact, non-focusable floating overlay, but cross-platform runtime behavior still needs device testing.
- Validated "Hey Spec" wake activation. The optional prototype is integrated, but its custom BPE keyword encoding, false-activation rate, and missed-detection rate remain unproven; it stays disabled by default.
- Voice-driven barge-in while SPECORS is speaking, a bounded priority queue, and a complete conversational VoiceDirector state machine. The initial typed cue policy is implemented, but interruption currently waits for the approval question to finish before opening the microphone.
- Packaged offline Kokoro playback and audible George identity validation on Windows, macOS, and Linux. The native engine and installer are integrated but have not passed desktop runtime acceptance tests.
- Automatic submission to coding applications (intentionally excluded; users always press Send themselves).

The global activation shortcut (Ctrl/Cmd + Shift + Space) opens the compact, non-focusable floating overlay and starts microphone capture automatically when the local speech model and microphone permission are ready. An optional local "Hey Spec" wake-phrase prototype is also present and remains off by default; custom phrase detection and acoustic performance have not yet passed validation.

## Project status

**Desktop handoff and voice foundation: in progress.** The branch includes a compact overlay, local voice capture, spoken approval, and a first native insertion path. Cross-platform CI and real desktop runtime validation remain mandatory; composer-level detection and semantic model provisioning remain unfinished. Semantic refinement is optional and must pass a separate configured local verifier before its output is used.

## Scope boundary

SPECORS is not a generic chatbot or autonomous coding agent. It is a local-first, intent-preserving prompt engineering companion with universal desktop handoff where supported and a standalone copy/paste fallback for every other destination. It does not require a dedicated integration for each coding app.

## License

No open-source license has been selected. Until one is added, standard copyright applies.


See [SPECORS_PRODUCT_SPEC.md](./SPECORS_PRODUCT_SPEC.md) for the complete product contract, engineering workstreams, and acceptance criteria.


## Voice session lifecycle

The desktop activation shortcut opens the compact, voice-only overlay and starts microphone capture when the offline speech model is installed and microphone permission is granted. A pause completes a transcription segment; it does **not** approve a handoff. SPECORS returns the transcript to the main workspace, prepares a candidate prompt, and waits for the user to review and edit it. The user must explicitly confirm that the prompt still preserves the original request before asking for handoff approval. A separate spoken approval is required before native insertion or clipboard handoff. SPECORS never presses Enter or submits the prompt.

The optional local "Hey Spec" wake-phrase prototype remains disabled by default. Wake detection is not consent to capture a request, approve a prompt, insert text, or submit anything. Native barge-in and packaged cross-platform runtime validation remain release gates. See [SPECORS_VOICE_ENGINE.md](./SPECORS_VOICE_ENGINE.md) for architecture, model provenance, and acceptance criteria.
