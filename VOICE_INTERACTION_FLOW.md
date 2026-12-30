# Voice Interaction and Consent Flow

## Product behaviour

SPECORS is an always-available voice session after activation. It must not end, deactivate, discard audio, or clear context merely because the user pauses.

A short pause is a cue to offer a handoff, not a command to stop listening.

## Expected interaction

1. The user activates SPECORS using the configured wake phrase or global shortcut.
2. The compact overlay appears and local microphone capture starts automatically.
3. Live transcription accumulates while the user speaks. Pauses do not clear or finalize the session.
4. After a configurable pause (initial target: approximately 1 second), SPECORS may ask: "Sir, may I type the prepared prompt into [active application]?"
5. The session remains recoverable. If the user says "not yet", "add more", or resumes speaking, the question is dismissed and capture continues; no audio or transcript is discarded.
6. If the user gives an affirmative response such as "yes", "go ahead", or "you can", SPECORS finalizes the current request, performs local intent-preserving prompt engineering, and checks for ambiguity/fidelity.
7. Only after affirmative consent and successful prompt preparation may SPECORS insert the prompt into the target composer.
8. The user reviews the inserted prompt and manually presses Send. SPECORS must never submit it.
9. If insertion is unavailable or rejected, SPECORS explains this using its own voice and presents the standalone copy/paste fallback.

## Consent requirements

- Consent must be explicit and specific to the current prompt and target application.
- A prior approval must not authorize later prompts.
- Silence is never consent.
- Ambiguous responses must result in a clarification, not insertion.
- "Not yet" and "add more" continue the same session.
- The overlay must always provide visible controls as an accessible alternative to voice responses.
- SPECORS must not type partial, live, or unreviewed engineering text into the destination while the user is still speaking.

## Audio/session requirements

- No silence-based deactivation or destructive end-of-turn timer.
- Pause detection may trigger the consent question only.
- Capture must remain recoverable across the question and response.
- Avoid capturing SPECORS's own TTS as user speech; use audio routing/echo cancellation and explicit capture gating around playback.
- Long sessions require bounded-memory streaming or local temporary-file spooling. Do not claim unlimited recording based on in-memory buffers.
- Live partial transcription should be incremental and locally processed.

## Target application requirements

- Target-agnostic OS-level insertion, not a fixed platform allowlist or one integration per coding app.
- Capture the active target safely before showing/focusing the overlay, then restore the target before insertion.
- Verify the target composer is still the intended focused field before typing.
- Never click Send, press Enter to submit, or otherwise execute the prompt.
- Report unsupported or blocked editors and offer standalone fallback.

## Acceptance tests

- A 1-second, 30-second, or longer pause never ends the active session.
- A pause can trigger the permission question without clearing accumulated audio/context.
- "Add more" resumes the same request.
- "Not yet" leaves the request intact and waits for more user input.
- "Yes" authorizes only the current prepared prompt and selected target.
- Silence or uncertain speech never authorizes insertion.
- Insertion leaves the destination composer populated but unsent.
- Unsupported insertion produces a spoken explanation and a copy/paste fallback.
- SPECORS TTS is not transcribed as user input.
