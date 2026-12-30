# SPECORS

**Turn natural language into precise instructions for vibe-coding tools — then transfer them directly into the active app.**

SPECORS is a desktop-first input companion. It accepts typed or spoken requests, preserves the user's intent, structures the request into clear engineering instructions, and transfers approved text into supported applications for review.

> **The platform optimizes expression, not intention.**

## Core principles

- Preserve the user's intent exactly.
- Never silently invent features, requirements, integrations, architecture, or scope.
- Remove redundant wording without losing meaning.
- Translate into technical language only where meaning is preserved.
- Ask concise questions when ambiguity prevents faithful translation.
- Keep the user in control of review and submission.

## Product flow

1. The user types or speaks a request.
2. SPECORS interprets and structures it.
3. It checks for ambiguity and scope drift.
4. The user reviews and edits the result.
5. SPECORS transfers approved text to a supported application's composer.

## Foundation technology

- Tauri 2
- React + TypeScript
- Vite
- Rust
- Tauri global-shortcut and clipboard-manager plugins

See [TECH_STACK.md](TECH_STACK.md) and [DESKTOP_SPIKE.md](DESKTOP_SPIKE.md) for decisions and validation boundaries.

## Run the desktop prototype

Prerequisites: Node.js 22+, current stable Rust (1.94+), and the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev
```

Build a desktop bundle:

```bash
npm run tauri build
```

Run frontend checks:

```bash
npm run check
```

The desktop foundation now includes a first-launch welcome, a lightweight preferred-editor setup, a voice-first home screen, and a polished floating-pill interaction preview with idle, listening, understanding, and review states. The preview is intentionally honest: microphone capture, AI prompt transformation, active-app detection, and target-specific direct composer insertion are not connected yet. Typed requests can be copied unchanged to the clipboard. The global activation shortcut (`Ctrl/Cmd + Shift + Space`) opens the app window.

## Documentation

- [Vision](VISION.md)
- [Product specification](PRODUCT_SPEC.md)
- [Architecture](ARCHITECTURE.md)
- [Technology decisions](TECH_STACK.md)
- [Desktop feasibility spike](DESKTOP_SPIKE.md)
- [Roadmap](ROADMAP.md)

## Project status

**Phase 1 — Foundation: complete.** The repository, product definition, desktop foundation, and cross-platform build validation are established. Later phases implement prompt intelligence and target-specific integrations.

## Scope boundary

SPECORS is not a generic chatbot, autonomous coding agent, or universal text-field replacement tool. It is an intent-preserving prompt engineering and transfer layer for a curated set of vibe-coding applications.

## License

No open-source license has been selected. Until one is added, standard copyright applies.
