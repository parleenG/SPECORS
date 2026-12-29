export type VoiceCue =
  | { type: "prompt-ready"; needsClarification: boolean }
  | { type: "approval-requested"; destination: string; targetAvailable: boolean }
  | { type: "prompt-typed"; destination: string }
  | { type: "insertion-failed" }
  | { type: "clarification-needed" }
  | { type: "prompt-copied" }
  | { type: "preview" };

export class VoiceDirector {
  private lastMessage = "";
  private lastSpokenAt = 0;

  resolve(cue: VoiceCue): string | null {
    const message = this.messageFor(cue).trim();
    if (!message) return null;

    const now = Date.now();
    if (message === this.lastMessage && now - this.lastSpokenAt < 1_500) {
      return null;
    }
    this.lastMessage = message;
    this.lastSpokenAt = now;
    return message;
  }

  reset(): void {
    this.lastMessage = "";
    this.lastSpokenAt = 0;
  }

  private messageFor(cue: VoiceCue): string {
    switch (cue.type) {
      case "prompt-ready":
        return cue.needsClarification
          ? "One detail needs your attention. Please review the clarification."
          : "Your prompt is ready for review.";
      case "approval-requested":
        return cue.targetAvailable
          ? `May I type the prepared prompt into the currently focused window in ${cue.destination}? Make sure its prompt box is selected. I will not press Send. Say yes, or say not yet to continue speaking.`
          : "I could not identify an external target window. May I copy the prepared prompt instead? Say yes, or say not yet to continue speaking.";
      case "prompt-typed":
        return `Your prompt has been typed into ${cue.destination}. Please review it and press Send yourself.`;
      case "insertion-failed":
        return "I could not safely type into that window. Your prompt is still available in SPECORS.";
      case "clarification-needed":
        return "I need one clarification before this prompt is ready. Please review the overlay.";
      case "prompt-copied":
        return "Your prompt has been copied. Paste it into your coding app, review it, then press Send when ready.";
      case "preview":
        return "Hello. I'm SPECORS. I'll help turn your ideas into precise instructions, while keeping you in control.";
    }
  }
}
