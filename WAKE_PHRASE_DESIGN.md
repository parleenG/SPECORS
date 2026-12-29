# Local wake-phrase engineering decision

## Goal

Add optional, on-device detection of the exact wake phrase **"Hey Spec"**. A successful detection must enter the existing shortcut activation path; it must not create a second, divergent voice-session implementation.

## Candidate runtime

The leading candidate is the Rust `sherpa-onnx` keyword-spotting API. Its Rust documentation lists streaming keyword spotting, and the upstream Rust example constructs a `KeywordSpotter`, feeds waveform chunks, decodes ready streams, and reads keyword results. The project advertises Windows, macOS, and Linux support, but SPECORS must verify the exact desktop target matrix rather than assume every crate feature works in every bundle.

Reference material:
- https://docs.rs/sherpa-onnx/latest/sherpa_onnx/
- https://github.com/k2-fsa/sherpa-onnx/blob/master/rust-api-examples/examples/keyword_spotter.rs

## Proposed lifecycle

1. Wake phrase is **off by default** and can be enabled explicitly in Preferences.
2. The UI shows a persistent, accessible microphone/standby indicator and a one-action off switch.
3. While armed, a dedicated low-cost keyword spotter receives short mono PCM frames locally. It does not invoke Whisper or the semantic model.
4. Only a confirmed `Hey Spec` detection emits the same internal activation event used by the global shortcut.
5. The existing activation handler snapshots the external target before showing SPECORS and starts the ordinary voice session.
6. After activation, wake detection is suspended while the normal session owns the microphone.
7. Dismissal returns to standby only if the user left wake mode enabled. Otherwise the microphone is released.
8. Microphone permission loss, model failure, device removal, app shutdown, or an explicit off action must stop capture and update the UI truthfully.

## Audio and privacy boundaries

- No cloud endpoint, network streaming, or remote speech service.
- Standby audio is processed in memory only; do not write standby frames to the existing transcription spool.
- Do not retain a rolling transcript or raw audio history.
- Keep only the minimum frame state required by the spotter and clear it on disarm.
- Do not begin Whisper transcription until the wake phrase is confirmed and the ordinary voice session starts.
- Wake phrase detection is not user approval for prompt insertion. The existing explicit approval flow remains mandatory.

## False activation and missed activation policy

- Require a model keyword result plus a short refractory/cooldown window to avoid repeated activations.
- Never infer approval from wake phrase detection.
- Ignore detections while SPECORS is already active, while its own TTS is speaking, or while microphone ownership is unavailable.
- Add replayable positive, negative, noisy-room, speech-similarity, and repeated-trigger audio fixtures before enabling the feature by default.
- Measure false activations per hour and missed detections across quiet, typical, and noisy conditions. Do not ship an unmeasured always-on default.

## Integration gates before adding a dependency

1. Verify current crate API and licensing; pin an exact crate version.
2. Build a minimal Rust spike on Windows, macOS, and Linux before integrating it into the main app.
3. Measure binary/package size and idle CPU/RAM with the selected KWS model.
4. Select a redistributable model with published provenance, license, and SHA-256.
5. Verify the phrase model supports the English phrase "Hey Spec" with an acceptable false-activation rate.
6. Test microphone permission, device switching, suspend/resume, TTS echo, shutdown, and shortcut coexistence.
7. Only then add a model manager, settings UI, and production lifecycle.

## Current status

Design decision only. No wake-word dependency or model is bundled, and no always-on microphone capture is enabled by this document. The Rust binding and upstream example demonstrate a plausible implementation route, not a completed SPECORS integration or a validated model.
