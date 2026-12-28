# SPECORS — Architecture Direction

## 1. Architectural objective

Separate understanding and prompt transformation from desktop interaction. The intelligence layer should be testable independently of the overlay and application integrations.

## 2. High-level components

### A. Interaction layer
- Floating desktop interface.
- Typed input and voice capture controls.
- Prompt preview and editing.
- Application and composer detection.
- Controlled text insertion.
- Keyboard accessibility and visible status/error feedback.

### B. Intelligence layer
- Input normalization.
- Intent and requirement extraction.
- Ambiguity detection.
- Prompt structuring.
- Technical wording refinement.
- Redundancy removal.
- Intent-fidelity validation.

### C. Integration adapters
Each supported application should have a narrowly scoped adapter responsible for:
- identifying the supported application and relevant composer;
- confirming that the intended target is available;
- inserting approved text;
- reporting success or failure;
- avoiding automatic submission.

### D. Local settings and privacy boundary
- Store user preferences locally where feasible.
- Make processing mode visible.
- Minimize prompt retention.
- Keep secrets out of logs and source control.
- Make cloud transmission explicit and optional where practical.

## 3. Request lifecycle

1. Capture the user's original input.
2. Preserve an immutable copy for comparison and recovery.
3. Extract explicit intent, requirements, and constraints.
4. Check for consequential ambiguity.
5. Ask for clarification when required.
6. Generate a structured prompt.
7. Validate that the output has not lost or added scope.
8. Present the prompt for user review.
9. Identify and verify the target application's composer.
10. Insert the approved text and report the result.

## 4. Intent-fidelity safeguards

The transformation pipeline should treat the original request as the source of truth.

- Maintain traceability between original requirements and output sections.
- Flag output statements that cannot be grounded in the user's request.
- Reject silent additions.
- Preserve explicit exclusions and constraints.
- Prefer clarification over unsupported inference.
- Keep optional recommendations separate from the generated prompt.

A useful evaluation model should measure both omission (lost intent) and commission (invented intent). Optimizing only for shorter output is insufficient.

## 5. Desktop integration strategy

Text insertion is platform- and application-dependent. Evaluate, in order:
1. Official application APIs or supported extension points.
2. Operating-system accessibility APIs.
3. Controlled keyboard input as a constrained fallback.

A target must be positively identified before insertion. If confidence is insufficient, SPECORS should stop and explain why rather than type into an uncertain location.

## 6. Data flow and trust boundaries

- Raw voice and typed input are sensitive user content.
- Speech recognition and language processing may run locally or through an explicitly disclosed external service.
- Application adapters should receive only the approved prompt and minimum targeting information.
- No application adapter should submit a prompt on the user's behalf in the MVP.

## 7. Proposed internal interfaces

These are conceptual boundaries, not finalized APIs:

- `InputCapture`: produces original text and input metadata.
- `IntentAnalysis`: returns explicit requirements, constraints, and ambiguities.
- `PromptComposer`: creates a structured prompt from validated intent.
- `FidelityValidator`: checks for omissions and unsupported additions.
- `TargetApplicationAdapter`: detects a supported target and inserts approved text.
- `SettingsStore`: manages local preferences and privacy choices.

## 8. Architecture decisions still open

No desktop framework, language model provider, speech engine, database, or packaging system is selected yet. These choices must be evaluated against the criteria in [TECH_STACK.md](TECH_STACK.md), not assumed in advance.
