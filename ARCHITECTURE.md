# SPECORS — Architecture

## 1. Architecture objective

Keep prompt intelligence independent from desktop interaction. The intelligence pipeline must be testable without launching the desktop shell, while application integrations remain isolated behind adapters.

## 2. Selected foundation

- **Desktop shell:** Tauri 2.
- **Frontend:** React + TypeScript + Vite.
- **Native boundary:** Rust.
- **Global activation:** Tauri global-shortcut plugin.
- **Approved text handoff:** Enigo native keyboard input behind a Rust/Tauri approval command, with Tauri clipboard-manager as an explicit fallback.

See [TECH_STACK.md](TECH_STACK.md) for decisions and trade-offs.

## 3. Components

### Interaction layer
- Floating desktop window.
- Typed input and later voice capture.
- Prompt preview and editing.
- Target application status.
- Explicit insert/handoff action.
- Clear focus, permission, and error states.

### Intelligence layer
- Input normalization.
- Intent and requirement extraction.
- Ambiguity detection.
- Prompt structuring.
- Technical wording refinement.
- Redundancy removal.
- Intent-fidelity validation.

### Application adapters
Each supported target has an isolated adapter responsible for:
- identifying the target application;
- locating or validating its prompt composer;
- transferring approved text;
- reporting success or failure;
- never submitting the prompt automatically in the MVP.

### Local settings and privacy boundary
- Keep settings local where practical.
- Minimize prompt and audio retention.
- Disclose external processing.
- Do not log raw prompts by default.

## 4. Request lifecycle

1. Capture the original request and preserve it for recovery.
2. Extract explicit intent, requirements, constraints, and exclusions.
3. Detect consequential ambiguity.
4. Ask a focused clarification when required.
5. Generate a structured prompt.
6. Check for omitted requirements and unsupported additions.
7. Present the result for user review.
8. Verify the selected target and composer.
9. Transfer only after explicit user action.
10. Report success or a safe failure.

## 5. Intent-fidelity safeguards

The original request is the source of truth.

- Maintain traceability between source requirements and output.
- Reject statements that cannot be grounded in the request.
- Preserve constraints and exclusions.
- Prefer clarification over unsupported inference.
- Keep optional suggestions separate from the prompt.
- Evaluate both omissions and invented scope.

## 6. Desktop integration strategy

Use a layered approach:

1. Official application APIs or supported extension points.
2. Operating-system accessibility APIs to identify an editable composer where available.
3. Clipboard-assisted transfer as a compatibility path.
4. Controlled keyboard input only when the target is positively identified, focus is restored and revalidated, and the user explicitly confirms insertion.

A generic clipboard write is not proof of direct composer insertion. If the active target or editable composer cannot be verified, do not type or paste into it.

### 6.1 Target snapshot and insertion gate

The desktop shell captures the foreground target before showing the non-focusable overlay. The snapshot includes application identity, process identity, and a stable window identity where the operating system provides one. When no stable window identity exists, matching requires an exact, non-empty window-title match as well as application and process identity.

The snapshot is evidence for a later check, not proof that a text composer is focused. The current native insertion slice verifies the foreground application and window immediately before typing, but does not yet introspect the target application's internal editor field. The user must select the intended prompt composer before activating SPECORS. A future accessibility adapter may add composer-level verification.

Immediately before any insertion attempt, the native adapter must:

- confirm the snapshot still matches the foreground application and window;
- confirm the target is not SPECORS itself;
- require explicit user approval for the prepared prompt;
- abort if focus, target identity, or native input permissions are uncertain;
- type text only into the still-focused window;
- never press Enter, click Send, or otherwise submit the prompt.

### 6.2 Platform adapters and capability reporting

Expose one shared insertion interface, backed by platform-specific implementations. Each adapter reports its capability state rather than claiming universal support.

- **Windows:** use supported native window and accessibility APIs; verify foreground identity immediately before insertion.
- **macOS:** require the relevant Accessibility permission for controlled input. Tauri documents that a window already focused cannot simply be unfocused by changing its focusable flag, so the overlay must remain non-focusable from creation and runtime behavior must be verified.
- **Linux:** distinguish X11 from Wayland. Keyboard simulation support and desktop security policies differ; Wayland support must be treated as experimental or unavailable unless the active portal/compositor path is verified.
- **Fallback:** preserve the approved prompt in SPECORS and offer an explicit copy action. A clipboard fallback is not reported as successful direct insertion.

Clipboard-assisted insertion must preserve and restore the user's previous clipboard contents where the platform permits. If restoration cannot be verified, disclose that limitation and avoid silently overwriting clipboard data.

### 6.3 Current native insertion boundary

The current milestone includes Enigo-based native text insertion after explicit approval. It revalidates the captured foreground application/window both before and after native input initialization, immediately before sending text. This reduces the focus-change window but cannot make OS-level focus switching atomic. The implementation does not inspect the target application's internal composer, restore focus, or guarantee compatibility with every desktop environment.

Treat Enigo as a platform input adapter, not proof of universal support. Keep platform capability reporting explicit and add OS-specific runtime validation before claiming support. macOS Accessibility permissions and Linux X11/Wayland differences must be handled and tested. If native input is unavailable or target identity changes, fail closed and preserve the prompt for explicit manual copy.

## 7. Data flow and trust boundaries

- Raw text and voice are user content and must be treated as sensitive.
- Local processing is preferred where practical.
- Cloud processing requires clear disclosure and user choice.
- Application adapters receive only the approved prompt and minimum target metadata.
- The MVP never submits or executes prompts automatically.

## 8. Conceptual interfaces

- `InputCapture`: original text and input metadata.
- `IntentAnalysis`: explicit requirements, constraints, and ambiguities.
- `PromptComposer`: structured prompt from validated intent.
- `FidelityValidator`: omission and unsupported-addition checks.
- `TargetApplicationAdapter`: target detection and approved transfer.
- `SettingsStore`: local preferences and privacy choices.

## 9. Current implementation boundary

The current branch includes the desktop shell, global activation, non-focusable overlay, local AudioWorklet capture, Whisper transcription, spoken approval, and an initial Enigo insertion adapter. The adapter revalidates the external window identity but does not verify the internal composer field or restore focus. It must remain capability-limited until runtime-tested on each supported OS. Linux Wayland is not a verified universal target. Prompt transformation remains deterministic and does not yet use a local semantic language model.
