# SPECORS — Product Specification

## 1. Product summary

SPECORS is a desktop-first companion for vibe-coding workflows. It accepts typed or spoken natural-language requests, converts them into clear and structured technical prompts while preserving intent, and inserts the result into a supported coding application's composer.

## 2. Target user and problem

**Target user:** A person using AI-powered coding applications who knows what they want to build or change but does not always know how to express the request in precise engineering language.

**Problem:** Rephrasing, structuring, and transferring prompts creates friction and can cause requirements to be lost or unintentionally changed.

## 3. MVP user journey

1. Open or activate the SPECORS floating interface.
2. Enter a request by typing or voice input.
3. Review the interpreted request and any detected ambiguity.
4. Receive a structured, technically clear prompt.
5. Edit or approve the prompt.
6. Insert it into the composer of a supported application.
7. The user independently decides whether to submit it.

## 4. Functional requirements

### Input
- Accept typed natural-language input.
- Support voice input.
- Show transcription before prompt transformation when practical.
- Provide clear recording, listening, and error states.

### Intent processing
- Identify the requested outcome and explicitly stated requirements.
- Preserve constraints, exclusions, named technologies, and user-provided context.
- Remove redundant wording without removing meaning.
- Structure information into useful sections when appropriate.
- Translate vague wording into precise technical language only when the intended meaning is clear.
- Detect material ambiguity and ask a focused clarification.
- Never silently add requirements or broaden scope.

### Review and transfer
- Display the complete generated prompt before insertion.
- Allow editing and regeneration.
- Make the target application clear.
- Insert text only into a supported, verified composer.
- Do not submit or execute the prompt automatically in the MVP.
- Provide a safe fallback when the target application or composer cannot be identified.

### Application support
- Begin with a curated list of vibe-coding applications.
- Validate each application's composer targeting and insertion behavior separately.
- Communicate compatibility and limitations honestly.
- Do not claim universal application support.

## 5. Non-functional requirements

- **Reliability:** insertion must not silently target the wrong field.
- **Privacy:** minimize collection and retention of user input; disclose any cloud processing.
- **Security:** protect local settings and any credentials; avoid logging raw prompts by default.
- **Accessibility:** support keyboard navigation and clear focus states.
- **Performance:** keep activation and ordinary local interactions responsive.
- **Portability:** evaluate Windows, macOS, and Linux support before selecting platform-specific implementation details.
- **Recoverability:** preserve the user's original text if processing or insertion fails.

## 6. MVP exclusions

The MVP does not include:
- autonomous code editing or execution;
- project-wide codebase analysis;
- agent orchestration or task delegation;
- automatic prompt submission;
- arbitrary desktop-wide text-field injection;
- automatic feature suggestions merged into user prompts;
- mandatory accounts or subscriptions;
- a promise of unlimited cloud inference.

These exclusions can be reconsidered only through an explicit product decision.

## 7. Acceptance criteria

A release candidate must demonstrate that:
- the output preserves all explicit requirements in a defined evaluation set;
- no unrequested feature or constraint is silently introduced;
- materially ambiguous requests trigger clarification rather than guessing;
- the user can inspect and edit output before insertion;
- insertion is restricted to a verified supported composer;
- failures leave the original request recoverable;
- privacy behavior and any external processing are clearly disclosed.

## 8. Open decisions

- Exact initial application support list.
- Desktop framework and OS integration approach.
- Local versus optional cloud language processing.
- Speech recognition engine and supported languages.
- Packaging, update, and signing strategy.
- Whether any account-based features are needed after MVP validation.
