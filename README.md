# SPECORS

**Turn natural language into precise instructions for vibe-coding tools — and send them directly to the active app.**

SPECORS is a desktop-first input companion for people building with AI-powered coding applications. It accepts typed or spoken requests, preserves the user's intent, structures the request into clear engineering instructions, and inserts the result into a supported application's composer for review.

> **The platform optimizes expression, not intention.**

## Core principles

- **Intent fidelity:** preserve what the user actually asked for.
- **No silent scope expansion:** never invent features, requirements, integrations, or architecture.
- **Clarity over verbosity:** remove noise while retaining useful detail.
- **Technical precision:** translate wording into engineering language only when meaning is preserved.
- **User control:** the user reviews and decides when to send.
- **Privacy-conscious by design:** prefer local processing where practical and disclose any external processing.

## Product flow

1. The user types or speaks a request.
2. SPECORS identifies the intended outcome and requirements.
3. It structures and clarifies the request without changing its scope.
4. The user reviews the resulting prompt.
5. SPECORS inserts it into a supported vibe-coding application's composer.

If an ambiguity could materially change the result, SPECORS asks a concise clarification instead of guessing.

## Documentation

- [Product vision](VISION.md)
- [Product specification](PRODUCT_SPEC.md)
- [Architecture direction](ARCHITECTURE.md)
- [Technology evaluation](TECH_STACK.md)
- [Development roadmap](ROADMAP.md)

## Project status

**Phase 1 — Foundation.** The initial product definition and technical direction are being established. Technology choices and platform integrations remain subject to validation.

## Scope boundary

SPECORS is not a general-purpose chatbot, autonomous coding agent, or generic text-field replacement tool. Its initial purpose is to improve the expression of a user's coding request and transfer that request into a curated set of supported vibe-coding applications.

## Development principles

- Build the smallest useful version first.
- Keep intent preservation testable.
- Make unsupported integrations explicit.
- Do not require an account unless a validated product need emerges.
- Do not promise unlimited cloud AI processing without a sustainable funding model.

## License

No open-source license has been selected yet. Until one is added, standard copyright applies.
