---
name: intent-fidelity-audit
description: Audit SPECORS prompt transformations for intent fidelity — zero omissions, zero invented scope, traceability verification.
---

# Skill: intent-fidelity-audit

## Harness Loading This File

Loaded by ECC harness when working on SPECORS Phase 2 fidelity validation and regression test evaluation.

## Agent Behaviour Changes

Enforces the SPECORS non-negotiable invariants as testable audit criteria:
1. Omission Check: Every explicit input requirement must appear in output.
2. Invention Check: No output statement without grounding in input.
3. Constraint Preservation: All constraints/exclusions preserved verbatim.
4. Traceability: Each output element traces to a specific input phrase.
5. Suggestion Separation: Optional suggestions never merged into primary prompt.

## No Existing Instruction File Covers This

No existing skill defines SPECORS-specific fidelity audit rules or regression test evaluation patterns.

## User's Verbatim Instruction

From VISION.md:
- "Preserve intent. Every meaningful requirement in the original request must remain represented."
- "Do not invent scope. Never silently add features, integrations, constraints, architecture, or implementation decisions."
- "The original request is the source of truth."

From ARCHITECTURE.md §5:
- "Maintain traceability between source requirements and output."
- "Reject statements that cannot be grounded in the request."
- "Evaluate both omissions and invented scope."

## Audit Protocol

For each input→output pair:
1. Parse input into structured requirements (outcomes, constraints, exclusions, context).
2. Parse output into structured sections.
3. Verify 1:1 coverage of explicit requirements → output items.
4. Flag any output item without input source as invention.
5. Verify all constraints/exclusions preserved.
6. Verify suggestions marked as "Optional Suggestions (Not Part of Prompt)".
7. Score: PASS (all checks pass) / FAIL (any violation) / WARN (minor formatting drift).

## Regression Test Contract

Test corpus items have:
```json
{
  "id": "unique-id",
  "input": "raw user text",
  "expected_sections": { "requirements": [...], "constraints": [...], "exclusions": [...] },
  "forbidden_in_output": [...],
  "category": "clear|ambiguous|scope-trap|exclusion|constraint|redundancy"
}
```

Evaluation: Run transform on all items → compare output to contract → report PASS/FAIL per item + aggregate fidelity score.