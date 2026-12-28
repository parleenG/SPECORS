# SPECORS — Product Vision

## Purpose

SPECORS is an intent-preserving input layer for vibe-coding applications. It helps a user express a development request clearly, technically, and efficiently, then transfers that request directly into a supported application's prompt composer.

It reduces the distance between what a person means and what they ask an AI coding tool to do.

## Vision statement

Make high-quality communication with AI coding tools feel natural: speak or type normally, receive a faithful and technically clear instruction, review it, and continue working in the tool already in use.

## Product philosophy

> **The platform optimizes expression, not intention.**

SPECORS may improve wording, organization, precision, and information density. It must not decide that the user should build something different.

### Non-negotiable rules

1. **Preserve intent.** Every meaningful requirement in the original request must remain represented.
2. **Do not invent scope.** Never silently add features, integrations, constraints, architecture, or implementation decisions.
3. **Clarify consequential ambiguity.** Ask before making an assumption that could materially change the requested outcome.
4. **Translate carefully.** Use technical terminology only when it preserves the user's meaning.
5. **Remove noise, not meaning.** Deduplicate repetition and remove filler without deleting useful context.
6. **Keep the user in control.** The user reviews the structured prompt and chooses when to send it.
7. **Be transparent.** Distinguish user-provided requirements from any optional suggestions. Suggestions must never be silently merged into the prompt.

## What success looks like

A user can describe a coding task in ordinary language and get a concise, structured instruction that:
- accurately represents the original request;
- is easier for a coding model to interpret;
- contains no unrequested scope;
- is inserted into the intended supported application's composer;
- remains editable and under the user's control.

## What SPECORS is not

- Not a generic chatbot.
- Not an autonomous coding agent.
- Not a tool that takes over the user's project.
- Not a system that adds "best practice" features without permission.
- Not a universal replacement for every text field on the desktop.

## Guiding product question

Does this capability help the user communicate their existing intention more clearly and transfer it reliably? If not, it is outside the product's core purpose.
