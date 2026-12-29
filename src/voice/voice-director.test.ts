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

  it("serializes speech and plays queued cues by priority", async () => {
    const director = new VoiceDirector();
    const spoken: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const speak = async (message: string) => {
      spoken.push(message);
      if (spoken.length === 1) await firstGate;
    };

    const first = director.enqueue({ type: "prompt-ready", needsClarification: false }, speak);
    const low = director.enqueue({ type: "preview" }, speak);
    const critical = director.enqueue({
      type: "approval-requested", destination: "Cursor", targetAvailable: true,
    }, speak);
    releaseFirst();
    await Promise.all([first, low, critical]);

    expect(spoken).toHaveLength(3);
    expect(spoken[0]).toContain("prompt is ready");
    expect(spoken[1]).toContain("May I type");
    expect(spoken[2]).toContain("Hello. I'm SPECORS");
  });

  it("bounds pending announcements and retains the higher-priority cue", async () => {
    const director = new VoiceDirector();
    const spoken: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const speak = async (message: string) => {
      spoken.push(message);
      if (spoken.length === 1) await firstGate;
    };

    const first = director.enqueue({ type: "prompt-ready", needsClarification: false }, speak);
    const queued = [
      director.enqueue({ type: "preview" }, speak),
      director.enqueue({ type: "prompt-ready", needsClarification: true }, speak),
      director.enqueue({ type: "prompt-copied" }, speak),
      director.enqueue({ type: "approval-requested", destination: "Cursor", targetAvailable: true }, speak),
    ];
    releaseFirst();
    await Promise.all([first, ...queued]);

    expect(spoken).toHaveLength(4);
    expect(spoken.some((message) => message.includes("May I type"))).toBe(true);
    expect(spoken.some((message) => message.startsWith("Hello. I'm SPECORS"))).toBe(false);
  });

  it("cancels queued announcements without interrupting the active utterance", async () => {
    const director = new VoiceDirector();
    const spoken: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const speak = async (message: string) => {
      spoken.push(message);
      if (spoken.length === 1) await firstGate;
    };

    const first = director.enqueue({ type: "prompt-ready", needsClarification: false }, speak);
    const queued = director.enqueue({ type: "preview" }, speak);
    director.cancelPending();
    releaseFirst();
    await Promise.all([first, queued]);

    expect(spoken).toHaveLength(1);
  });
});
