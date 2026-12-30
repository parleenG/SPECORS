# SPECORS privacy and local data-flow notes

**Status:** implementation notes for the current release candidate, not a legal privacy policy or a guarantee about the host operating system.

## Default processing

- Typed requests and prepared prompts are processed by the local SPECORS application. The default deterministic intent parser does not call a hosted AI service.
- The app does not require an account, cloud sync, or a SPECORS-operated inference service.
- Draft text and prepared prompts remain in application memory during the session. The current app does not provide cross-device sync or a server-side prompt history.
- Preferences such as the selected destination, voice settings, wake-phrase preference, and optional local-model configuration are stored in the app webview's local storage.

## Voice and audio

- Microphone access begins only after the user activates voice capture or explicitly enables the optional wake-phrase standby feature.
- Normal voice capture is transcribed with the locally installed Whisper model. Audio is not intentionally uploaded to a SPECORS-operated service.
- Completed audio segments are temporarily written to the application's local cache for bounded, sequential transcription. The application removes each segment after transcription and performs startup cleanup of stale spool files. A crash or forced power-off can leave temporary cache data until the next successful startup cleanup.
- Optional wake-phrase detection processes short audio frames locally. Standby audio is not intentionally saved or transcribed.
- Optional Kokoro speech generation runs locally after the user explicitly downloads the model. If Kokoro is unavailable, the app only offers operating-system voices marked as local by the browser/OS.

## Network activity

The current app's expected network activity is limited to user-initiated model downloads and the optional local semantic-model connection:

- Whisper model download: Hugging Face model hosting.
- Wake-phrase model download: the sherpa-onnx GitHub release.
- Kokoro voice model download: the sherpa-onnx GitHub release.
- Optional semantic refinement: a user-configured HTTP endpoint restricted to loopback addresses (localhost, 127.0.0.1, or ::1). The native client disables proxy use and redirects. The user must run the local model server and choose two distinct model identifiers.

Model downloads are checked against pinned sizes and SHA-256 digests before activation. The user should review upstream model licenses and provenance; the app retains the Kokoro model's upstream LICENSE file with its assets.

## Handoff

- Native text insertion is attempted only after prompt review and a separate explicit spoken approval.
- The app revalidates the foreground application's process/window identity immediately before typing.
- SPECORS does not press Enter or submit the prompt. The user remains responsible for reviewing the target composer and sending it.
- Clipboard fallback places the prepared prompt on the device clipboard only after explicit approval. The clipboard is controlled by the operating system and may be visible to other applications.

## Limits and user controls

- The host operating system controls microphone permissions, local storage, clipboard access, installed speech voices, and process/window metadata.
- The optional wake phrase is disabled by default and should remain experimental until false-activation and missed-detection rates are measured on supported devices.
- The browser-only Android preview does not access Tauri-native microphone, model, overlay, or insertion commands.
- To stop voice capture, use the configured activation shortcut to dismiss the overlay or stop capture from the main workspace. To disable standby listening, switch it off in Preferences.

No privacy claim in this document substitutes for review of the exact release binary, third-party dependencies, upstream model terms, or applicable legal requirements.
