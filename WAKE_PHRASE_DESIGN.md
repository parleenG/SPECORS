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

## Remaining production validation gates

1. Complete licensing and redistribution review for the pinned sherpa-onnx crate and selected model.
2. Replay human-reviewed positive and negative audio fixtures for "Hey Spec". CI now tokenizes the phrase from the pinned model BPE vocabulary and initializes sherpa-onnx with the generated custom keyword, but this does not establish acoustic detection accuracy.
3. Add human-reviewed positive and negative audio fixtures, including similar-sounding phrases and noisy-room samples.
4. Measure false activations per hour, missed detections, CPU, memory, and package size on representative hardware.
5. Test microphone permission loss, device removal/change, suspend/resume, TTS echo, app shutdown, and shortcut coexistence.
6. Verify the standby microphone is released on every failure, dismissal, and app lifecycle path.
7. Complete Windows, macOS, and Linux packaged desktop runtime tests before calling the feature supported.

## Current implementation status

An opt-in prototype is integrated, with wake mode off by default:
- The app can install the pinned English KWS model and initialize the native sherpa-onnx keyword spotter.
- Standby audio is captured with an AudioWorklet, resampled to 16 kHz, grouped into bounded in-memory frames, and passed to the native spotter sequentially.
- Standby audio is not written to disk, transcribed, or sent to a network service.
- A confirmed keyword result stops standby capture before entering the ordinary voice-session activation path.
- Microphone-track termination and processor errors stop standby mode and report an error.
- The wake phrase is not insertion approval; explicit prompt approval remains required.

This is an implementation prototype, not a validated wake-word feature. The custom BPE representation for "Hey Spec" has not yet been proven with representative audio. The current optional upstream-fixture smoke test exercises the upstream keyword file, not SPECORS's custom keyword. False-activation and missed-detection rates have not been measured. Keep the feature off by default and do not advertise it as production-supported until every remaining gate above passes.
