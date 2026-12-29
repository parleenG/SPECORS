export type VoiceCue =
  | { type: "prompt-ready"; needsClarification: boolean }
  | { type: "approval-requested"; destination: string; targetAvailable: boolean }
  | { type: "prompt-typed"; destination: string }
  | { type: "insertion-failed" }
  | { type: "clarification-needed" }
  | { type: "prompt-copied" }
  | { type: "preview" };

type PendingCue = {
  message: string;
  priority: number;
  sequence: number;
  speak: SpeakMessage;
  resolve: () => void;
};

type SpeakMessage = (message: string) => Promise<void>;

const MAX_PENDING_CUES = 3;

export class VoiceDirector {
  private lastMessage = "";
  private lastSpokenAt = 0;
  private queue: PendingCue[] = [];
  private draining = false;
  private sequence = 0;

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

  enqueue(cue: VoiceCue, speak: SpeakMessage): Promise<void> {
    const message = this.resolve(cue);
    if (!message) return Promise.resolve();

    return new Promise((resolve) => {
      const item: PendingCue = {
        message,
        priority: this.priorityFor(cue),
        sequence: this.sequence++,
        speak,
        resolve,
      };

      if (this.queue.length >= MAX_PENDING_CUES) {
        let lowestIndex = 0;
        for (let index = 1; index < this.queue.length; index += 1) {
          if (this.queue[index].priority < this.queue[lowestIndex].priority) {
            lowestIndex = index;
          }
        }
        if (this.queue[lowestIndex].priority >= item.priority) {
          resolve();
          return;
        }
        this.queue.splice(lowestIndex, 1)[0].resolve();
      }

      this.queue.push(item);
      this.queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
      void this.drain();
    });
  }

  cancelPending(): void {
    for (const item of this.queue.splice(0)) item.resolve();
  }

  reset(): void {
    this.cancelPending();
    this.lastMessage = "";
    this.lastSpokenAt = 0;
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const item = this.queue.shift()!;
        try {
          await item.speak(item.message);
        } catch {
          // Voice output is best-effort; a failed cue must not block later cues.
        } finally {
          item.resolve();
        }
      }
    } finally {
      this.draining = false;
      if (this.queue.length > 0) void this.drain();
    }
  }

  private priorityFor(cue: VoiceCue): number {
    switch (cue.type) {
      case "approval-requested":
      case "insertion-failed":
        return 100;
      case "clarification-needed":
        return 90;
      case "prompt-typed":
      case "prompt-copied":
        return 70;
      case "prompt-ready":
        return 50;
      case "preview":
        return 10;
    }
  }

  private messageFor(cue: VoiceCue): string {
    switch (cue.type) {
      case "prompt-ready":
        return cue.needsClarification
          ? "One detail needs your attention. Please review the clarification."
          : "Your prompt is ready for review.";
      case "approval-requested":
        return cue.targetAvailable
          ? `May I type the prepared prompt into ${cue.destination}'s currently focused window? Make sure its prompt box is selected. I will not press Send. Say yes, or say not yet to continue speaking.`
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
