# SPECORS — Technology Decisions

## Status

**Phase 1 decision: selected.** The initial desktop foundation uses Tauri 2, React, TypeScript, Vite, and Rust.

This is a validated direction for the shell and native integration boundary, not a claim that every target application's composer integration is already proven.

## Selected foundation

| Layer | Selection | Reason |
|---|---|---|
| Desktop runtime | Tauri 2 | Native desktop shell with cross-platform Windows, macOS, and Linux support |
| UI | React | Familiar component model for a compact, interactive overlay |
| Language | TypeScript | Typed UI and integration contracts |
| Frontend tooling | Vite | Lightweight development server and production bundling |
| Native layer | Rust | Desktop lifecycle, native plugins, and platform-specific integration boundary |
| Global shortcut | Official Tauri global-shortcut plugin | Supported on Windows, macOS, and Linux |
| Clipboard | Official Tauri clipboard-manager plugin | Cross-platform approved-text handoff |
| Initial state | In-memory React state | No persistence requirement for the foundation prototype |

## Runtime requirements

- Node.js 22 or a compatible supported LTS release for frontend tooling.
- Current stable Rust toolchain. Tauri's official plugin workspace currently requires Rust 1.94 or newer.
- Platform-specific Tauri build prerequisites, documented by Tauri for each operating system.

## Integration decision

The foundation prototype uses a **user-initiated clipboard handoff** as the safe baseline. It does not pretend that clipboard access alone is equivalent to verified direct insertion into every coding application's composer.

The integration layer will use application-specific adapters. Prefer official extension APIs or accessibility APIs where available. Any keyboard-driven insertion must verify the target and require an explicit user action. Unsupported or uncertain targets must fail safely.

## Processing decision

No AI provider, model, speech engine, or remote service is selected in Phase 1. Phase 2 will evaluate local-first processing and optional disclosed cloud inference. Prompt content should not be sent to a service without a clear user-facing disclosure and choice.

## Why not Electron for the first prototype?

Electron remains a viable alternative, but Tauri is the better initial fit for a lightweight companion with native OS integration. Reconsider only if a measured integration or compatibility blocker outweighs the runtime footprint and native boundary advantages.

## Decision references

- [Tauri 2 documentation](https://v2.tauri.app/)
- [Tauri global shortcut plugin](https://v2.tauri.app/plugin/global-shortcut/)
- [Tauri clipboard manager plugin](https://v2.tauri.app/plugin/clipboard/)
- [Official Tauri plugin support matrix](https://github.com/tauri-apps/plugins-workspace/tree/v2)

## Reconsideration triggers

Revisit this decision only if the prototype reveals a concrete blocker in:
- required OS-level window behavior;
- supported application detection and composer targeting;
- accessibility or text insertion reliability;
- packaging, signing, or installation on a target OS;
- resource use that materially harms the user experience.
