# Release acceptance checklist

This checklist distinguishes automated checks from runtime acceptance. A passing CI run does not prove microphone, overlay, focus, or text-insertion behaviour on a real desktop.

## Isolated Android browser preview

This preview does not change the existing `/root/projects/SPECORS` working directory and does not require editing source files.

Run in Debian:

```bash
git clone --depth 1 --branch integration/release-candidate \
  https://github.com/parleenG/SPECORS.git \
  /tmp/SPECORS-android-preview

cd /tmp/SPECORS-android-preview
npm ci
npx vite --host 0.0.0.0 --port 1420 --strictPort
```

Open Chrome on the same Android device:

- Main workspace: `http://127.0.0.1:1420`
- Voice overlay visual preview: `http://127.0.0.1:1420/overlay.html`

The overlay preview is visual only in a normal browser. It cannot access Tauri events or native window controls. The main page can be used to inspect mobile layout, onboarding, typed request preparation, prompt editing, review confirmation, clarification gating, and clipboard fallback where the browser grants clipboard permission.

Stop the server with Ctrl+C. Remove only the temporary preview when finished:

```bash
rm -rf /tmp/SPECORS-android-preview
```

Do not run `git reset`, `git clean`, or checkout commands in the existing development workspace for this preview.

## Automated CI gates

- [ ] TypeScript typecheck
- [ ] Production frontend build
- [ ] Intelligence and approval regression tests
- [ ] Rust formatting
- [ ] Native Rust unit tests
- [ ] Windows desktop bundle
- [ ] macOS desktop bundle
- [ ] Linux desktop bundle
- [ ] Build artifacts uploaded and downloadable

## Desktop runtime acceptance

- [ ] Fresh install launches without a recovery/splash loop.
- [ ] Microphone permission is requested and denial produces a recoverable message.
- [ ] Offline Whisper model installs, verifies, and transcribes locally.
- [ ] Pause completes a transcript segment; it never approves or inserts a prompt.
- [ ] Long capture is segmented and local spool files are removed after transcription.
- [ ] Overlay opens with the global shortcut, remains non-focusable, and can be toggled closed without losing the draft.
- [ ] Overlay drag and saved position work after closing and reopening.
- [ ] Optional Kokoro installation verifies and produces local speech; fallback voice is clearly identified.
- [ ] User can interrupt or stop speech without leaving the app in a stuck state.
- [ ] Prepared prompt remains editable in the main workspace.
- [ ] Editing the source draft or prepared prompt invalidates the review confirmation.
- [ ] Consequential ambiguity or failed fidelity blocks handoff.
- [ ] Handoff requires review confirmation and a separate explicit spoken approval.
- [ ] Native insertion is tested only with a known target composer selected and a fresh target snapshot.
- [ ] Changing the foreground application/window blocks insertion.
- [ ] Native insertion never sends Enter or triggers a submit action.
- [ ] Clipboard fallback works when target verification or native input is unavailable.
- [ ] Wake phrase remains off by default; false activations and missed detections are measured before enabling it by default.

## Known acceptance boundaries

- Composer-level accessibility detection is not implemented. The user must focus the intended prompt field before activation; the app verifies the external window identity, not the internal editor control.
- Voice barge-in while SPECORS is speaking has not been accepted as implemented. The current flow starts listening after a spoken cue completes.
- The wake phrase is an experimental opt-in prototype, not a validated always-on feature.
- Android browser preview is not a native Android build and does not validate desktop-native capabilities.
- The repository has no selected open-source license. Do not publish a versioned release until the repository owner chooses one.
