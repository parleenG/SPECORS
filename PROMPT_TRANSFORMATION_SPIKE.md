# SPECORS Prompt Transformation Quality Spike

**Status:** Candidate-quality review artifact; not a production engine or benchmark result.  
**Baseline:** `main`  
**Candidate evaluated:** conservative, deterministic structuring and redundancy removal. No LLM or external service was used to produce these examples.

## Evaluation rules

The candidate may:
- remove repeated wording and filler;
- make the requested action and explicitly stated constraints easier to scan;
- preserve uncertainty and unspecified choices;
- convert informal wording into technical language only when the meaning is unchanged.

The candidate must not:
- select frameworks, databases, APIs, architecture, authentication methods, or deployment platforms that the user did not specify;
- turn an aspiration into a measurable acceptance criterion without evidence;
- broaden a requested change into adjacent features;
- silently resolve a material ambiguity.

These examples are authored synthetic fixtures. They are useful for inspecting behavior, but they are **not** evidence of human-reviewed model accuracy.

## 20 input → candidate output examples

### 1. CRUD feature

**Input**

> make me a simple page where i can add projects and edit them later, and delete them too. don't make it complicated.

**Candidate output**

> Build a simple project-management page that lets users add projects, edit existing projects, and delete projects. Keep the implementation uncomplicated. Do not add functionality beyond these operations unless clarification is requested.

**Audit:** Preserves all three operations and the simplicity constraint. Does not invent fields, roles, persistence, or UI framework.

### 2. Debugging

**Input**

> login is randomly failing for some people, look into it and fix the actual issue not just hide the error.

**Candidate output**

> Investigate why login fails intermittently for some users. Identify and fix the underlying cause rather than suppressing or hiding the error. Do not assume a cause before examining the failure.

**Audit:** Preserves intermittent impact and root-cause requirement. Does not invent an authentication provider or diagnosis.

### 3. UI request

**Input**

> make the settings screen less messy, its hard to find stuff, but keep all the settings that are already there.

**Candidate output**

> Reorganize the settings screen to make existing settings easier to find. Retain every setting currently available; do not remove or add settings as part of this change.

**Audit:** Preserves discoverability and retention. “Do not add” is a conservative scope boundary implied by the request to reorganize existing settings, not a new feature.

### 4. Dashboard

**Input**

> i need a dashboard with analytics for my app.

**Candidate output**

> Create an analytics dashboard for the application. The specific metrics, data sources, visualizations, and user roles have not been specified; clarify them if they materially affect the implementation.

**Audit:** Does not invent charts, metrics, database, or authentication. Flags material missing details without blocking a basic interpretation.

### 5. API integration

**Input**

> connect the app to stripe so payments work, we already have the stripe account.

**Candidate output**

> Integrate the application with Stripe so it can process payments. The existing Stripe account should be used. Confirm the required payment flows and the current application integration points before choosing an implementation.

**Audit:** Preserves Stripe and existing-account context. Does not invent checkout type, subscription billing, webhooks, or payment methods.

### 6. Responsive behavior

**Input**

> this page looks okay on laptop but breaks on phone. fix mobile without messing up desktop.

**Candidate output**

> Fix the page's layout and behavior on mobile devices while preserving the current desktop experience. Verify both mobile and desktop layouts after the change.

**Audit:** Preserves mobile repair and desktop non-regression. Does not invent breakpoints or CSS framework.

### 7. Performance

**Input**

> the app feels slow when opening the big list, make it faster but don't change what it does.

**Candidate output**

> Improve the performance of opening the large list while preserving its existing behavior and functionality. Identify the source of the delay before selecting an optimization.

**Audit:** Preserves target and behavior constraint. Does not prescribe caching, pagination, virtualization, or a performance target.

### 8. Testing

**Input**

> add tests around the checkout because we keep breaking it. don't rewrite checkout itself.

**Candidate output**

> Add tests covering the existing checkout behavior to reduce regressions. Do not rewrite or otherwise change the checkout implementation as part of this task.

**Audit:** Preserves test-only scope and regression motivation. Does not invent a test framework or coverage percentage.

### 9. Refactoring

**Input**

> clean up this file its become a mess, but no behavior changes please.

**Candidate output**

> Refactor the specified file to improve code organization and readability without changing its behavior.

**Audit:** Removes redundant phrasing while preserving the no-behavior-change constraint. Does not expand to neighboring files.

### 10. Search

**Input**

> add search to the users list. it should find people by name or email.

**Candidate output**

> Add search to the users list. Search must match users by name or email address.

**Audit:** Preserves both searchable fields. Does not invent fuzzy matching, filters, sorting, or server-side search.

### 11. File upload

**Input**

> let people upload profile pics, and show the picture after they upload it.

**Candidate output**

> Allow users to upload a profile picture and display that picture after the upload completes.

**Audit:** Preserves upload and post-upload display. Does not invent file types, size limits, storage provider, cropping, or moderation.

### 12. Database migration

**Input**

> we need to rename the customer field to client in the db but existing data can't get lost.

**Candidate output**

> Rename the database field `customer` to `client` while preserving all existing data. Confirm the affected schema and dependent code before applying the migration.

**Audit:** Preserves exact rename and data-retention constraint. Dependency inspection is a necessary implementation precaution, not an added product feature.

### 13. Logging

**Input**

> add better logs for failed jobs so we can understand why they fail. don't log secrets.

**Candidate output**

> Improve logging for failed jobs so their failure causes can be investigated. Do not include secrets in log output.

**Audit:** Preserves diagnostic purpose and explicit secret exclusion. Does not invent a logging vendor or retention policy.

### 14. Third-party integration

**Input**

> when a new order comes in send it to our warehouse system. we haven't decided how the warehouse api works yet.

**Candidate output**

> Define an integration that sends each new order to the warehouse system. The warehouse API contract is not yet decided, so do not assume endpoints, authentication, payload structure, or delivery guarantees. Clarify the API contract before implementing the connection.

**Audit:** Preserves trigger and destination, explicitly retains the unresolved API dependency. Does not invent the integration contract.

### 15. Accessibility

**Input**

> keyboard users can't use the modal properly, make it work without a mouse.

**Candidate output**

> Update the modal so it can be operated using a keyboard without requiring a mouse. Verify the relevant keyboard interactions and focus behavior.

**Audit:** Preserves keyboard-only goal. Focus verification is directly relevant to modal keyboard operation; no specific key behavior is invented.

### 16. Documentation

**Input**

> write docs for the setup process because new devs keep getting stuck. don't change the setup scripts.

**Candidate output**

> Document the existing development setup process so new developers can follow it. Do not modify the setup scripts.

**Audit:** Preserves audience, purpose, and explicit exclusion. Does not invent documentation format or onboarding automation.

### 17. Automation

**Input**

> every night check if the report is ready and tell me when it is. don't generate the report, another system does that.

**Candidate output**

> Add a nightly check for whether the report is ready and notify the user when it is. Do not generate or modify the report; another system is responsible for producing it.

**Audit:** Preserves schedule, condition, notification, and exclusion. Notification channel remains unspecified.

### 18. Multi-step feature

**Input**

> user should be able to save a draft, come back later, and publish it when ready. drafts shouldn't be public.

**Candidate output**

> Allow users to save a draft, return to it later, and publish it when ready. Drafts must not be publicly accessible before publication.

**Audit:** Preserves lifecycle and privacy requirement. Does not invent autosave, collaboration, version history, or permissions model.

### 19. Bug with uncertain cause

**Input**

> sometimes the export downloads an empty file. maybe its the date filter but i'm not sure. can you fix it.

**Candidate output**

> Investigate and fix the issue where exports sometimes download as empty files. The date filter is a possible cause, not a confirmed diagnosis; verify it rather than assuming it is responsible.

**Audit:** Preserves uncertainty. Does not convert the user's guess into a requirement or diagnosis.

### 20. Broad architecture request

**Input**

> our backend is getting hard to maintain, split it into services or something, but don't make it more expensive to run.

**Candidate output**

> Improve the maintainability of the backend while keeping its operating cost from increasing. The phrase “split it into services or something” expresses a possible direction rather than a settled architecture; assess alternatives and clarify the acceptable cost boundary before committing to a service split.

**Audit:** Preserves maintainability goal and cost constraint. Does not silently mandate microservices. “Cost from increasing” is qualitative and requires a baseline to verify.

## Spike observations

| Case | Candidate behavior | Main remaining uncertainty |
|---|---|---|
| 1–3 | Faithful restructuring | Whether the added scope boundary is too prescriptive in case 3 |
| 4–6 | Preserves underspecification | When missing detail is material enough to ask immediately |
| 7–10 | Keeps task scope narrow | What counts as measurable performance or test coverage when none is supplied |
| 11–14 | Avoids implementation invention | How much implementation precaution belongs in the prompt versus internal guidance |
| 15–18 | Preserves functional constraints | Whether inferred verification steps should be separated from user requirements |
| 19–20 | Preserves uncertainty | How the engine should represent hypotheses and unresolved trade-offs structurally |

### Preliminary conclusion

The conservative deterministic approach can improve clarity for many requests without selecting technologies or expanding scope. It is not sufficient on its own for reliable semantic interpretation, contradiction detection, or deciding when an ambiguity is material. The examples also expose an important design issue: the engine must distinguish **user requirements** from **implementation guidance inferred as necessary to carry out those requirements**.

No model-quality claim can be made from this synthetic, manually authored set.

## Engine options

### A. Deterministic local/rule-based

- **Privacy:** Requests remain local.
- **Inference cost:** None.
- **Latency:** Low and predictable.
- **Strength:** Strong control over formatting, deduplication and explicit constraints.
- **Weakness:** Brittle on paraphrase, implicit relationships, contradictions and nuanced ambiguity.

### B. Hosted LLM

- **Privacy:** Request content is sent to the selected provider. Prompts may contain code or private context, so this requires explicit informed selection and clear disclosure.
- **Cost:** Provider and usage dependent.
- **Latency:** Network and provider dependent.
- **Strength:** Better semantic interpretation and natural technical rewriting.
- **Weakness:** Can invent details, omit constraints, or produce confident but incorrect interpretations. Validation is still required.

### C. Local-first hybrid

- **Privacy:** Local model inference and deterministic checks can keep request content on-device.
- **Cost:** No hosted inference charge, but hardware and model storage requirements apply.
- **Latency:** Hardware/model dependent; potentially slower on low-memory systems.
- **Strength:** Combines deterministic scope controls with local semantic capability.
- **Weakness:** More implementation complexity; local model quality and resource requirements must be measured.

### Recommendation

Prototype a **local-first hybrid**, with a deterministic baseline always available and semantic refinement strictly optional. Require provenance mapping, independent drift checks, explicit user review, and deterministic fallback whenever validation is uncertain.

This is a recommendation, not a provider/model selection. No hosted provider or model should be configured until the user explicitly chooses it.

## Required next validation

Before implementing the production pipeline:
1. Have a human reviewer label the 20 examples for requirement retention, unsupported additions, constraint retention, clarity and ambiguity handling.
2. Add adversarial pairs where a one-word qualifier or exclusion changes the meaning.
3. Evaluate at least one candidate model only after the user chooses the inference route.
4. Record false acceptance and false rejection, not just average quality.
5. Expand to a larger human-reviewed corpus before making product-level quality claims.

## Scope discipline

**Deliberately not implemented in this spike:**
- No application code or UI changes.
- No model, provider, API, or inference server selection.
- No network calls, telemetry, or third-party service.
- No voice work.
- No target-app insertion work.
- No automatic feature suggestions or architecture selection.
- No claim that synthetic examples prove semantic fidelity.

## Self-check against product principles

- [x] Original goals and explicit constraints are retained in the candidate examples.
- [x] Unspecified technologies and implementation choices are not silently filled in.
- [x] Redundant wording is removed where meaning is unchanged.
- [x] Technical language is used only to clarify the original request.
- [x] Material ambiguity and user uncertainty are surfaced instead of guessed.
- [x] User review and provider choice remain explicit.
- [x] Scope is limited to a quality spike; no unrelated product capabilities were added.

**Exit status:** Demonstration artifact exists. This does not complete the transformation-engine workstream or establish model quality.
