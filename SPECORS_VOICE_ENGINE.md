# SPECORS Voice Identity and Local TTS

## Product requirement

SPECORS is a voice-first desktop companion, not a transcription widget. It must speak concise, calm, professional, slightly futuristic feedback and support natural spoken interaction while preserving user control.

The voice layer has four distinct responsibilities:

1. **Voice output:** speak short status, clarification, confirmation, and handoff messages.
2. **Conversation policy:** choose when to speak, when to stay silent, and when to ask a concise clarification.
3. **Barge-in:** stop current speech immediately when the user starts speaking, dismisses the session, or explicitly interrupts.
4. **Preferences:** voice selection, speed, volume, and silent mode, persisted locally.

Speech output is never insertion approval. Only the explicit approval flow may authorize typing into the previously focused target. Speech output never presses Send or Enter.

## Selected local engine

Use the existing pinned `sherpa-onnx = 2.0.4` dependency and its Rust `OfflineTts` API with the Kokoro English model family.

- Default voice: `bm_george` (British English male).
- Kokoro English v0.19 speaker ID: `9` for `bm_george`.
- Alternative voices can be exposed by speaker ID only after validating the model's published mapping.
- Default speed: `1.0`.
- TTS inference runs locally; no audio or text is sent to a cloud speech provider.
- Model assets are installed under the application data directory, separate from the Whisper ASR and wake phrase model directories.
- The model's own LICENSE file must be retained and included in release notices.

Authoritative implementation references:
- sherpa-onnx Rust example: https://github.com/k2-fsa/sherpa-onnx/blob/master/rust-api-examples/examples/kokoro_tts_en_lexicon.rs
- Kokoro model and speaker mapping: https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html
- sherpa-onnx Rust API: https://docs.rs/sherpa-onnx/2.0.4/sherpa_onnx/

## Runtime architecture

`VoiceDirector` owns conversation-level speech policy and receives typed events; UI components must not synthesize arbitrary strings directly.

Proposed pipeline:

`VoiceDirector event -> response policy -> local TTS worker -> bounded PCM/WAV result -> audio playback controller`

The worker must:
- Initialize one reusable OfflineTts engine rather than loading the model for every utterance.
- Run inference off the UI thread.
- Limit input text length and output duration.
- Serialize synthesis calls or use a dedicated worker queue.
- Return generated audio to the frontend without writing transcripts or audio to persistent history.
- Surface model unavailable, synthesis failure, and cancellation as explicit typed results.
- Keep generated audio in memory and release it after playback.

The playback controller must:
- Support immediate cancellation (barge-in), dismissal, and replacement by a newer utterance.
- Avoid overlapping speech.
- Respect silent mode, volume, and speed preferences.
- Never block microphone capture or the overlay event loop.
- Use a small bounded queue; stale status announcements are dropped rather than played late.

## Conversation behavior

The assistant voice should be concise and contextual. Example intents, not fixed scripts:
- Session opened: brief acknowledgement.
- Listening: no repeated announcements.
- Transcription complete: tell the user a draft is ready.
- Clarification needed: ask only the unresolved question.
- Approval requested: clearly state the destination and ask permission.
- Inserted: say the prompt was typed and remind the user to review and submit it manually.
- Failure: explain the safe fallback without implying that insertion succeeded.

Do not speak every UI notice. Avoid repetitive narration, long monologues, and speaking over the user.

## Preferences

Persist locally:
- `voiceOutputEnabled` (silent mode is the inverse).
- `voiceId` (default `bm_george`).
- `voiceSpeed` (default 1.0, validated range).
- `voiceVolume` (default 0.85, validated range).

A preview action should synthesize a short original test sentence. Preference changes apply to the next utterance; a user-triggered voice change or silent mode should stop current playback immediately.

## Current implementation status (2026-12-29)

- Local Whisper ASR and the explicit approval flow exist.
- Short status feedback currently uses the browser's installed local system voices.
- Preferences now expose local system voice selection, rate, pitch, volume, and a preview action. This is a compatibility/fallback layer, not the dedicated bundled SPECORS voice.
- The native Kokoro TTS engine, verified model installer, VoiceDirector, cancellable playback controller, and actual offline runtime tests are **not yet implemented**.
- Do not label the product as having a dedicated offline voice until the Kokoro engine has been integrated and exercised in a packaged desktop build.

## Acceptance tests before claiming completion

1. Clean install downloads and verifies the exact model assets; corrupted or incomplete assets fail closed.
2. Offline synthesis succeeds after installation with networking disabled.
3. Default voice is verified audibly as `bm_george`, not inferred from a UI label.
4. Voice selection and speed/volume settings persist across restart.
5. Silent mode produces no speech.
6. Barge-in, dismiss, and replacement utterances stop playback promptly.
7. Long or repeated status events cannot create an unbounded queue.
8. Model absence, corrupted assets, and inference failures produce a clear silent fallback.
9. ASR microphone capture, wake-phrase standby, and TTS playback do not contend for the microphone or leak audio.
10. Windows, macOS, and Linux package builds and runtime smoke tests pass.

## Licensing and distribution gate

Before bundling or downloading model assets, verify the exact upstream model archive, its included license, redistribution obligations, asset integrity, and platform package size. Keep the source and model license notices visible in the app's third-party notices. Do not infer the model's license from the runtime crate's license.
