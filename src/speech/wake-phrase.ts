import { invoke } from "@tauri-apps/api/core";
import wakePhraseWorkletUrl from "./wake-phrase-worklet.js?url";
import { StreamingFloat32Resampler } from "./resample-float";

const KWS_FRAME_SAMPLES = 4_096;
const MAX_PENDING_FRAMES = 8;

export type WakePhraseCaptureOptions = {
  onWakePhrase: () => void;
  onError: (error: Error) => void;
};

/**
 * Streams bounded, in-memory mono PCM frames to the local native keyword
 * spotter. Browser audio is resampled to 16 kHz before it reaches Rust.
 * It never writes standby audio to disk or invokes transcription.
 */
export class WakePhraseCapture {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: AudioWorkletNode | null = null;
  private silentGain: GainNode | null = null;
  private disposed = false;
  private starting = false;
  private processing = false;
  private pendingFrames: Float32Array[] = [];
  private sampleBuffer = new Float32Array(KWS_FRAME_SAMPLES);
  private sampleOffset = 0;
  private resampler: StreamingFloat32Resampler | null = null;
  private options: WakePhraseCaptureOptions;

  constructor(options: WakePhraseCaptureOptions) {
    this.options = options;
  }

  async start(): Promise<void> {
    if (this.starting || this.stream || this.context || this.disposed) {
      throw new Error("Wake phrase capture is already active or disposed.");
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This desktop runtime does not expose microphone capture.");
    }

    this.starting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("Wake phrase capture was cancelled.");
      }
      this.stream = stream;

      let context: AudioContext;
      try {
        // Prefer the KWS native rate so the browser can perform its own
        // device-to-context conversion when the platform supports it.
        context = new AudioContext({ sampleRate: 16_000, latencyHint: "interactive" });
      } catch {
        // Some desktop audio backends reject 16 kHz contexts. The streaming
        // resampler below handles the actual rate reported by the fallback.
        context = new AudioContext({ latencyHint: "interactive" });
      }
      this.context = context;
      this.resampler = new StreamingFloat32Resampler(context.sampleRate);
      await context.audioWorklet.addModule(wakePhraseWorkletUrl);
      if (this.disposed) throw new Error("Wake phrase capture was cancelled.");
      await context.resume();
      if (this.disposed) throw new Error("Wake phrase capture was cancelled.");

      this.source = context.createMediaStreamSource(stream);
      this.processor = new AudioWorkletNode(context, "specors-wake-capture-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: "explicit",
        channelInterpretation: "speakers",
      });
      this.silentGain = context.createGain();
      this.silentGain.gain.value = 0;

      this.processor.onprocessorerror = () => {
        if (this.disposed) return;
        this.options.onError(new Error("The local wake audio processor stopped unexpectedly. Standby listening has been disabled."));
        void this.dispose();
      };
      this.processor.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!(event.data instanceof Float32Array) || this.disposed) return;
        this.processAudioBlock(event.data);
      };

      for (const track of stream.getAudioTracks()) {
        track.addEventListener("ended", () => {
          if (this.disposed) return;
          this.options.onError(new Error("Microphone access ended. Wake phrase standby has been disabled."));
          void this.dispose();
        }, { once: true });
      }

      this.source.connect(this.processor);
      this.processor.connect(this.silentGain);
      this.silentGain.connect(context.destination);
    } catch (error) {
      await this.dispose();
      throw error instanceof Error ? error : new Error("Could not initialize local wake phrase audio.");
    } finally {
      this.starting = false;
    }
  }

  private processAudioBlock(input: Float32Array): void {
    if (this.disposed) return;
    let resampled: Float32Array;
    try {
      if (!this.resampler) throw new Error("The local audio resampler is not initialized.");
      resampled = this.resampler.process(input);
    } catch (error) {
      this.options.onError(error instanceof Error ? error : new Error("Could not resample wake phrase audio."));
      void this.dispose();
      return;
    }

    let offset = 0;
    while (offset < resampled.length && !this.disposed) {
      const count = Math.min(KWS_FRAME_SAMPLES - this.sampleOffset, resampled.length - offset);
      this.sampleBuffer.set(resampled.subarray(offset, offset + count), this.sampleOffset);
      this.sampleOffset += count;
      offset += count;

      if (this.sampleOffset === KWS_FRAME_SAMPLES) {
        if (this.pendingFrames.length >= MAX_PENDING_FRAMES) {
          this.options.onError(new Error("Local wake detection fell behind. Standby listening has been stopped to avoid unbounded audio buffering."));
          void this.dispose();
          return;
        }
        const completeFrame = this.sampleBuffer;
        this.sampleBuffer = new Float32Array(KWS_FRAME_SAMPLES);
        this.sampleOffset = 0;
        this.pendingFrames.push(completeFrame);
        void this.drainFrames();
      }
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
      if (!this.disposed) {
        this.options.onError(error instanceof Error ? error : new Error("Local wake phrase detection failed."));
        await this.dispose();
      }
    } finally {
      this.processing = false;
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingFrames = [];
    this.sampleBuffer = new Float32Array(0);
    this.sampleOffset = 0;
    this.resampler = null;

    if (this.processor) {
      this.processor.onprocessorerror = null;
      this.processor.port.onmessage = null;
      this.processor.port.postMessage({ type: "stop" });
      this.processor.port.close();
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
