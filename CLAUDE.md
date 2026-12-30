# SPECORS — Project Guide

## Harness Loading This File

This CLAUDE.md is loaded by the ECC (Everything Claude Code) plugin harness, which provides 72 specialized agents, 329 skills, and 99 commands for software development. The harness enables agent-first development with test-driven enforcement, security-first practices, and plan-before-execute workflows.

## Agent Behaviour Changes

When this file is present, the following agent behaviours are activated:

1. **planner** agent — Automatically used for complex feature requests and implementation planning
2. **code-reviewer** agent — Automatically invoked after code modifications for quality, security, and maintainability reviews
3. **tdd-guide** agent — PROACTIVELY enforced for new features and bug fixes, ensuring 80%+ test coverage via write-tests-first methodology
4. **security-reviewer** agent — Automatically used for security-sensitive code (auth, payments, user data, file ops, API calls, crypto)
5. **typescript-reviewer** agent — Automatically used for all TypeScript/JavaScript code changes
6. **react-reviewer** agent — Automatically used for .tsx/.jsx file changes

## No Existing Instruction File Covers This

The SPECORS project does not have an existing CLAUDE.md, which means:
- No project-specific agent orchestration conventions are documented
- No phase-gated workflow specifications exist for this codebase
- No project-level coding style preferences are recorded
- No project-specific security or testing requirements are defined

This file fills that gap by documenting the SPECORS project's architecture, phase boundaries, development workflow, and code standards.

## User's Verbatim Instruction

From the SPECORS Product Spec and Roadmap:
- "SPECORS is an intent-preserving input layer for vibe-coding applications" (VISION.md)
- "Make high-quality communication with AI coding tools feel natural: speak or type normally, receive a faithful and technically clear instruction, review it, and continue working in the tool already in use." (VISION.md)
- "The platform optimizes expression, not intention. SPECORS may improve wording, organization, precision, and information density. It must not decide that the user should build something different." (VISION.md, non-negotiable rule)
- Phase 1 exit criteria: "Desktop shell, global activation, clipboard handoff, CI validation" (ROADMAP.md)
- Phase 2 planned deliverables: "Intent and requirement extraction, ambiguity detection and clarification, structured prompt generation" (ROADMAP.md)

## Development Workflow

### Phase Gates

| Phase | Status | Key Deliverables |
|---|---|---|
| **Phase 1 — Foundation** | Complete | Tauri 2 + React + TS + Vite + Rust shell, global activation, clipboard handoff, CI validation |
| **Phase 2 — Intelligence** | Planned | Intent extraction, ambiguity detection, structured prompt generation, regression test set |
| **Phase 3 — Integration** | Planned | Application-specific composer detection, safe text insertion, user review before transfer |
| **Phase 4 — Polish** | Planned | Cross-platform reliability, accessibility, privacy/security review |
| **Phase 5 — Release** | Planned | Public distribution, installation guidance, compatibility matrix |

### Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server |
| `npm run build` | Build frontend assets |
| `npm run check` | TypeScript strict check |
| `npm run tauri` | Tauri CLI (dev, build, sync) |
| `npm run preview` | Preview production build |

### Code Standards

- **TypeScript**: Strict mode, no `any`, use Zod for validation, explicit types on public APIs
- **React**: Function components only, hooks rules (rules-of-hooks, exhaustive-deps), PascalCase components
- **Rust**: `cargo check` before commit, clippy lints, immutability patterns
- **Testing**: 80%+ minimum coverage, TDD (RED-GREEN-REFACTOR), unit + integration + E2E
- **Immutability**: Never mutate existing objects, always create new copies with spread operator
- **No hardcoded secrets**: Environment variables only, validate at startup
- **Error handling**: Explicit try-catch, user-friendly messages, never silently swallow errors
- **Input validation**: Validate at system boundaries, schema-based with Zod, fail fast

### Directory Structure

```
src/                          # React frontend
  App.tsx                     # Main application component
  main.tsx                    # Entry point
  styles.css                  # Global styles
src-tauri/                    # Tauri native layer
  Cargo.toml                  # Rust package configuration
  tauri.conf.json             # Tauri plugin configuration
  capabilities/               # Feature capabilities
skills/                       # SPECORS-specific skills (to be created)
agents/                       # SPECORS-specific agents (to be created)
CLAUDE.md                     # This file
```

## Running /doctor

After setting up the complete harness, run `/doctor` to verify:
- Plugin marketplace status and ECC installation
- Agent, skill, and command availability
- Hook configuration for project and global settings
- Project-specific CLAUDE.md recognition
- Memory and configuration integrity
- Cross-platform build readiness

Run: `! /doctor`