import { invoke } from "@tauri-apps/api/core";

export type WakePhraseCaptureOptions = {
  onWakePhrase: () => void;
  onError: (error: Error) => void;
};

/**
 * Streams short, in-memory mono PCM frames to the local native keyword spotter.
 * It never writes audio to disk and never calls the transcription pipeline.
 */
export class WakePhraseCapture {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private disposed = false;
  private processing = false;
  private pendingFrames: Float32Array[] = [];
  private options: WakePhraseCaptureOptions;

  constructor(options: WakePhraseCaptureOptions) {
    this.options = options;
  }

  async start(): Promise<void> {
    if (this.stream || this.disposed) throw new Error("Wake phrase capture is already active or disposed.");
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This desktop runtime does not expose microphone capture.");

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    try {
      this.context = new AudioContext({ sampleRate: 16_000, latencyHint: "interactive" });
      await this.context.resume();
      this.source = this.context.createMediaStreamSource(this.stream);
      this.processor = this.context.createScriptProcessor(4096, 1, 1);
      this.silentGain = this.context.createGain();
      this.silentGain.gain.value = 0;
      this.processor.onaudioprocess = (event) => {
        if (this.disposed) return;
        const input = event.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input);
        if (this.pendingFrames.length >= 8) {
          this.options.onError(new Error("Local wake detection fell behind. Standby listening was stopped to avoid unbounded audio buffering."));
          void this.dispose();
          return;
        }
        this.pendingFrames.push(frame);
        void this.drainFrames();
      };
      this.source.connect(this.processor);
      this.processor.connect(this.silentGain);
      this.silentGain.connect(this.context.destination);
    } catch (error) {
      await this.dispose();
      throw error instanceof Error ? error : new Error("Could not initialize local wake phrase audio.");
    }
  }

  private async drainFrames(): Promise<void> {
    if (this.processing || this.disposed) return;
    this.processing = true;
    try {
      while (this.pendingFrames.length > 0 && !this.disposed) {
        const frame = this.pendingFrames.shift()!;
        const detected = await invoke<boolean>("process_wake_phrase_audio", { samples: Array.from(frame) });
        if (detected && !this.disposed) {
          await this.dispose();
          this.options.onWakePhrase();
          return;
        }
      }
    } catch (error) {
      this.options.onError(error instanceof Error ? error : new Error("Local wake phrase detection failed."));
      await this.dispose();
    } finally {
      this.processing = false;
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingFrames = [];
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try { this.processor.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.source) {
      try { this.source.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.silentGain) {
      try { this.silentGain.disconnect(); } catch { /* already disconnected */ }
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.processor = null;
    this.source = null;
    this.silentGain = null;
    if (this.context) {
      await this.context.close().catch(() => undefined);
      this.context = null;
    }
    await invoke("stop_wake_phrase_spotter").catch(() => undefined);
  }
}
