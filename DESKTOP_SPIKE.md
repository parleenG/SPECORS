# Phase 1 — Desktop Feasibility Spike

## Decision

Use **Tauri 2 + React + TypeScript + Vite + Rust** for the initial SPECORS desktop foundation.

## Evidence reviewed

The official Tauri documentation confirms:
- the global-shortcut plugin supports Windows, macOS, and Linux;
- the clipboard-manager plugin supports desktop platforms including Windows, macOS, and Linux;
- Tauri's official plugin workspace currently requires Rust 1.94 or newer.

References:
- [Global shortcut plugin](https://v2.tauri.app/plugin/global-shortcut/)
- [Clipboard manager plugin](https://v2.tauri.app/plugin/clipboard/)
- [Official plugin support matrix](https://github.com/tauri-apps/plugins-workspace/tree/v2)

## Prototype scope

The repository now contains a Tauri desktop shell with:
- a compact, always-on-top main window;
- a global activation shortcut: `Ctrl/Cmd + Shift + Space`;
- a typed request field;
- an explicit clipboard handoff action;
- status feedback that keeps the original draft available after a failure;
- scoped clipboard permission for the main window.

## What this proves

The selected stack provides documented cross-platform primitives for a desktop overlay, global activation, and approved-text clipboard handoff. The frontend and Rust boundary are separated, allowing later prompt intelligence and application adapters to be developed independently.

## What this does not prove

Clipboard handoff is not equivalent to direct insertion into a specific coding application's composer. No target application is claimed as supported yet. The following still require target-specific validation:
- reliable application identity detection;
- composer discovery and focus verification;
- accessibility permissions and platform behavior;
- paste/insertion reliability under each supported desktop OS;
- safe behavior when the target is unavailable or ambiguous.

These checks belong to the application-integration milestone and must be completed before any target is advertised as supported.

## Validation

A GitHub Actions workflow builds the desktop application on:
- Ubuntu 24.04;
- macOS latest;
- Windows latest.

The workflow runs strict TypeScript checks and invokes the Tauri desktop bundler on each runner. Passing CI validates the codebase's cross-platform build configuration; it does not replace hands-on testing of window behavior or target-app insertion on physical desktops.
