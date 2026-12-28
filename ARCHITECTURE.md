# SPECORS — Architecture

## 1. Architecture objective

Keep prompt intelligence independent from desktop interaction. The intelligence pipeline must be testable without launching the desktop shell, while application integrations remain isolated behind adapters.

## 2. Selected foundation

- **Desktop shell:** Tauri 2.
- **Frontend:** React + TypeScript + Vite.
- **Native boundary:** Rust.
- **Global activation:** Tauri global-shortcut plugin.
- **Approved text handoff:** Tauri clipboard-manager plugin.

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
2. Operating-system accessibility APIs.
3. Clipboard-assisted transfer as a compatible fallback.
4. Controlled keyboard input only when the target is positively identified and the user explicitly confirms the action.

A generic clipboard write is not considered proof of direct composer insertion. If the active target cannot be verified, do not type or paste into it.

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

The Phase 1 prototype establishes the desktop shell, global activation, and clipboard handoff. Prompt transformation, voice capture, target-specific composer detection, and direct insertion are not implemented in this foundation milestone.
