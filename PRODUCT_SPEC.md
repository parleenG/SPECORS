# SPECORS — Product Specification

## 1. Product summary

SPECORS is a desktop-first companion for vibe-coding workflows. It accepts typed or spoken requests, converts them into clear and structured technical prompts while preserving intent, and transfers approved text into a supported coding application's composer.

## 2. Target user and problem

**Target user:** A person using AI-powered coding applications who knows what they want to build or change but does not always know how to express the request in precise engineering language.

**Problem:** Rephrasing, structuring, and transferring prompts creates friction and can cause requirements to be lost or unintentionally changed.

## 3. MVP user journey

1. Activate SPECORS.
2. Enter a request by typing or voice.
3. Review the interpreted request and any detected ambiguity.
4. Receive a structured, technically clear prompt.
5. Edit or approve the prompt.
6. Transfer it into a supported application's composer.
7. The user independently decides whether to submit it.

## 4. Functional requirements

### Input
- Accept typed natural-language input.
- Support voice input.
- Show transcription before transformation when practical.
- Provide clear recording and error states.

### Intent processing
- Identify requested outcomes and explicit requirements.
- Preserve constraints, exclusions, technologies, and supplied context.
- Remove redundancy without removing meaning.
- Structure information into useful sections.
- Translate wording into technical language only when meaning is clear.
- Detect material ambiguity and ask a focused clarification.
- Never silently add requirements or broaden scope.

### Review and transfer
- Show the complete prompt before transfer.
- Allow editing and regeneration.
- Make the target application clear.
- Transfer text only to a verified supported composer.
- Never submit or execute the prompt automatically.
- Provide a safe fallback when a target cannot be identified.

### Application support
- Start with a curated list of supported vibe-coding applications.
- Validate each target's detection and insertion behavior independently.
- Communicate compatibility and limitations honestly.
- Do not claim universal application support.

## 5. Non-functional requirements

- **Reliability:** never silently target the wrong field.
- **Privacy:** minimize collection and retention; disclose external processing.
- **Security:** protect settings and credentials; avoid raw prompt logging by default.
- **Accessibility:** keyboard navigation and clear focus states.
- **Performance:** responsive activation and ordinary local interactions.
- **Portability:** Windows, macOS, and Linux feasibility.
- **Recoverability:** preserve original input if processing or transfer fails.

## 6. MVP exclusions

- Autonomous code editing or execution.
- Project-wide codebase analysis.
- Agent orchestration or task delegation.
- Automatic prompt submission.
- Arbitrary desktop-wide text-field injection.
- Automatic feature suggestions merged into prompts.
- Mandatory accounts or subscriptions.
- Unlimited cloud inference promises.

## 7. Phase 1 prototype boundary

The current prototype validates the Tauri desktop shell, global activation, basic typed-input UI, and user-initiated clipboard handoff. It is a foundation prototype, not a finished prompt optimizer. Voice, model-backed transformation, application-specific composer detection, and direct insertion are outside Phase 1 implementation.

## 8. Acceptance criteria

- Explicit requirements remain represented in transformed output.
- No unrequested feature or constraint is silently introduced.
- Consequential ambiguity triggers clarification.
- The user can inspect and edit output before transfer.
- Transfer is restricted to verified supported targets.
- Failures leave the original request recoverable.
- Privacy behavior and external processing are disclosed.

## 9. Open product decisions

- Exact initial application support list.
- Target-specific integration and composer verification.
- Local model and optional hosted inference strategy.
- Speech engine and supported languages.
- Packaging, signing, and update strategy.
