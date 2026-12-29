import { describe, expect, it } from "vitest";
import { VoiceDirector } from "./voice-director";

describe("VoiceDirector", () => {
  it("keeps insertion confirmation explicit and never implies sending", () => {
    const director = new VoiceDirector();
    const message = director.resolve({ type: "prompt-typed", destination: "Cursor" });
    expect(message).toContain("typed into Cursor");
    expect(message).toContain("press Send yourself");
    expect(message).not.toMatch(/I sent|I submitted|sending now/i);
  });

  it("includes the selected destination in approval requests", () => {
    const director = new VoiceDirector();
    expect(director.resolve({ type: "approval-requested", destination: "VS Code", targetAvailable: true }))
      .toContain("into VS Code");
  });

  it("asks to copy instead when no external target was captured", () => {
    const director = new VoiceDirector();
    const message = director.resolve({
      type: "approval-requested",
      destination: "Cursor",
      targetAvailable: false,
    });
    expect(message).toContain("copy the prepared prompt instead");
    expect(message).toContain("not yet");
    expect(message).not.toContain("press Send");
  });

  it("deduplicates an identical cue during the short cooldown", () => {
    const director = new VoiceDirector();
    expect(director.resolve({ type: "prompt-ready", needsClarification: false })).not.toBeNull();
    expect(director.resolve({ type: "prompt-ready", needsClarification: false })).toBeNull();
  });

  it("distinguishes clarification from a ready prompt", () => {
    const director = new VoiceDirector();
    expect(director.resolve({ type: "prompt-ready", needsClarification: true }))
      .toContain("clarification");
  });

  it("resets deduplication when a new session begins", () => {
    const director = new VoiceDirector();
    const cue = { type: "prompt-ready", needsClarification: false } as const;
    director.resolve(cue);
    director.reset();
    expect(director.resolve(cue)).not.toBeNull();
  });
});
