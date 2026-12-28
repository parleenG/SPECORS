# SPECORS — Technology Evaluation

## Status

**No technology stack has been selected.** Selection is a Phase 1 decision and must follow a small validation exercise rather than preference or trend.

## 1. Evaluation requirements

The stack must support:
- a lightweight desktop-first floating interface;
- Windows, macOS, and Linux feasibility;
- reliable keyboard, focus, and accessibility behavior;
- OS-level application detection and text insertion;
- voice capture and a local speech-recognition option;
- local-first operation where practical;
- maintainable application-specific integrations;
- secure packaging and updates;
- a free-to-use product model with transparent operating costs.

## 2. Desktop framework candidates

Evaluate a small shortlist such as:

| Candidate | Why evaluate it | Main question |
|---|---|---|
| Tauri | Desktop shell with a web-based UI and native integration options | Are required OS integrations practical across all target platforms? |
| Electron | Mature desktop ecosystem and broad compatibility | Is its runtime footprint acceptable for a lightweight companion? |
| Native platform implementations | Direct access to platform capabilities | Is the maintenance cost across three desktop OSes justified? |

These are candidates, not decisions or endorsements.

## 3. Intelligence processing

Evaluate:
- local model/runtime options for privacy and offline capability;
- optional hosted inference for quality where users explicitly enable it;
- a provider-neutral interface so the product is not locked to one model vendor;
- deterministic validation around the model output.

The language model must not be the only safeguard against scope expansion. Intent-fidelity checks and user review are product requirements.

## 4. Speech recognition

Evaluate local speech recognition first, considering:
- accuracy across supported languages and accents;
- resource usage;
- latency;
- offline behavior;
- licensing and redistribution terms;
- platform compatibility.

Cloud speech recognition, if offered, must be clearly disclosed.

## 5. OS integration

Prototype application detection and text insertion independently on each target OS. Prefer official extension points or accessibility APIs. Treat simulated keyboard input as a fallback with safeguards, not as universal reliability.

## 6. Storage

Prefer minimal local configuration storage. The MVP should avoid storing raw prompts or audio unless a user-facing feature requires it and the retention behavior is explicit.

## 7. Cost and licensing constraints

- Prefer permissively licensed open-source dependencies where suitable.
- Verify each dependency's current license before distribution.
- Avoid mandatory paid services.
- Do not advertise unlimited cloud processing unless funding and usage limits make that claim sustainable.
- Keep external provider integrations optional where practical.

## 8. Decision record template

For each selected technology, record:
- requirement it satisfies;
- alternatives considered;
- cross-platform limitations;
- privacy and security implications;
- license and distribution implications;
- performance and resource impact;
- maintenance risk;
- reason for selection.

## 9. Phase 1 exit condition

A stack is selected only after a minimal desktop-shell prototype and a text-insertion feasibility spike have been evaluated on the intended operating systems.
