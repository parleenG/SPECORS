import captureWorkletUrl from "./capture-worklet.js?url";

const TARGET_RATE = 16_000;
const TRANSCRIPTION_CHUNK_SECONDS = 30;
const PAUSE_CONFIRMATION_MS = 1_200;
const SPEECH_RMS_THRESHOLD = 0.012;
const MAX_PENDING_TRANSCRIPTION_SEGMENTS = 2;

export class PauseDetector {
  private speechDetected = false;
  private speechCandidateSamples = 0;
  private quietSamples = 0;
  private fired = false;

  constructor(
    private readonly sampleRate: number,
    private readonly threshold = SPEECH_RMS_THRESHOLD,
    private readonly pauseMs = PAUSE_CONFIRMATION_MS,
    private readonly speechAttackMs = 120,
  ) {}

  process(samples: Float32Array): boolean {
    if (this.fired || samples.length === 0) return false;
    let energy = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const sample = Number.isFinite(samples[index]) ? samples[index] : 0;
      energy += sample * sample;
    }
    const rms = Math.sqrt(energy / samples.length);

    if (!this.speechDetected) {
      if (rms >= this.threshold) {
        this.speechCandidateSamples += samples.length;
        if (this.speechCandidateSamples >= this.sampleRate * this.speechAttackMs / 1000) {
          this.speechDetected = true;
          this.quietSamples = 0;
        }
      } else {
        // Brief clicks and isolated noisy frames must not start a voice turn.
        this.speechCandidateSamples = 0;
      }
      return false;
    }

    // A lower release threshold avoids chopping speech when its volume fluctuates.
    if (rms >= this.threshold * 0.65) {
      this.quietSamples = 0;
      return false;
    }

    this.quietSamples += samples.length;
    if (this.quietSamples < this.sampleRate * this.pauseMs / 1000) return false;
    this.fired = true;
    return true;
  }
}

export function resampleTo16k(input: Float32Array, sourceRate: number): Int16Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
    throw new Error("The microphone returned an invalid sample rate.");
  }
  const outputLength = Math.floor(input.length * TARGET_RATE / sourceRate);
  const output = new Int16Array(outputLength);
  const ratio = sourceRate / TARGET_RATE;

  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - left;
    const leftValue = Number.isFinite(input[left]) ? input[left] : 0;
    const rightValue = Number.isFinite(input[right]) ? input[right] : 0;
    const value = Math.max(-1, Math.min(1, leftValue * (1 - fraction) + rightValue * fraction));
    output[index] = value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff);
  }
  return output;
}

export function encodePcm16Base64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = "";
  const stride = 0x8000;
  for (let index = 0; index < bytes.length; index += stride) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + stride, bytes.length)));
  }
  return btoa(binary);
}

export function splitPcm16IntoBase64Segments(
  samples: Int16Array,
  maxSeconds = TRANSCRIPTION_CHUNK_SECONDS,
): string[] {
  if (!Number.isInteger(maxSeconds) || maxSeconds < 1) {
    throw new Error("The transcription segment size must be a positive whole number of seconds.");
  }
  const chunkSize = TARGET_RATE * maxSeconds;
  const encoded: string[] = [];
  for (let offset = 0; offset < samples.length; offset += chunkSize) {
    const segment = samples.subarray(offset, Math.min(offset + chunkSize, samples.length));
    if (segment.length >= TARGET_RATE / 4) encoded.push(encodePcm16Base64(segment));
  }
  return encoded;
}

/**
 * Captures at most one 30-second source-audio segment in memory. Completed
 * segments are immediately handed to the local transcription callback; the
 * entire session is never retained as a single audio buffer.
 */
export class MicrophoneCapture {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: AudioWorkletNode | null = null;
  private mute: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleCount = 0;
  private disposed = false;
  private stopped = false;
  private pauseDetector: PauseDetector | null = null;
  private onTurnComplete: (() => void) | null = null;
  private onSegment: ((pcmBase64: string, index: number) => Promise<string>) | null = null;
  private transcriptions: Promise<string>[] = [];
  private pendingSegments = 0;
  private segmentIndex = 0;
  private sampleRate = TARGET_RATE;
  private resolveWorkletFlush: ((error?: Error) => void) | null = null;
  private onCaptureError: ((error: Error) => void) | null = null;

  async start(
    onTurnComplete?: () => void,
    onSegment?: (pcmBase64: string, index: number) => Promise<string>,
    onCaptureError?: (error: Error) => void,
  ): Promise<void> {
    this.onTurnComplete = onTurnComplete ?? null;
    this.onSegment = onSegment ?? null;
    this.onCaptureError = onCaptureError ?? null;
    if (this.disposed) throw new Error("This microphone session has already ended.");
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is unavailable in this desktop environment.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });

    if (this.disposed) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Microphone capture was cancelled.");
    }
    this.stream = stream;

    try {
      const context = new AudioContext();
      this.context = context;
      await context.audioWorklet.addModule(captureWorkletUrl);
      if (this.disposed) throw new Error("Microphone capture was cancelled.");
      await context.resume();
      if (this.disposed) throw new Error("Microphone capture was cancelled.");
      this.sampleRate = context.sampleRate;
      this.pauseDetector = new PauseDetector(context.sampleRate);
      this.source = context.createMediaStreamSource(stream);
      this.processor = new AudioWorkletNode(context, "specors-capture-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: "explicit",
        channelInterpretation: "speakers",
      });
      this.mute = context.createGain();
      this.mute.gain.value = 0;

      this.processor.onprocessorerror = () => {
        const error = new Error("The audio processor stopped unexpectedly. Restart voice capture to continue.");
        const resolveFlush = this.resolveWorkletFlush;
        this.resolveWorkletFlush = null;
        resolveFlush?.(error);
        this.onCaptureError?.(error);
        this.dispose();
      };

      this.processor.port.onmessage = (event: MessageEvent<Float32Array | { type: string }>) => {
        if (event.data instanceof Float32Array) {
          if (!this.stopped && !this.disposed) this.processAudioSamples(event.data);
          return;
        }
        if (event.data?.type === "flushed") {
          this.resolveWorkletFlush?.();
          this.resolveWorkletFlush = null;
        }
      };

      this.source.connect(this.processor);
      this.processor.connect(this.mute);
      this.mute.connect(context.destination);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  async stop(): Promise<string[]> {
    if (this.disposed) throw new Error("This microphone session has already ended.");
    await this.flushWorkletBuffer();
    this.stopped = true;
    this.disconnectGraph();
    this.flushSegment();

    const transcripts = await Promise.all(this.transcriptions);
    if (transcripts.length === 0) {
      throw new Error("That recording was too short. Try speaking for a little longer.");
    }
    return transcripts;
  }

  private async flushWorkletBuffer(): Promise<void> {
    const processor = this.processor;
    if (!processor || this.disposed) return;
    // A suspended AudioContext cannot run its AudioWorklet processor. Resume
    // before requesting the final partial block, including after backpressure.
    if (this.context?.state === "suspended") {
      await this.context.resume();
    }

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.resolveWorkletFlush = null;
        reject(new Error("Audio capture could not flush its final samples. Please try again."));
      }, 2_000);

      this.resolveWorkletFlush = (error) => {
        window.clearTimeout(timeout);
        if (error) reject(error);
        else resolve();
      };
      processor.port.postMessage({ type: "flush" });
    });
  }

  private processAudioSamples(input: Float32Array): void {
    if (!this.context || this.stopped || this.disposed) return;
    const segmentLimit = Math.floor(this.context.sampleRate * TRANSCRIPTION_CHUNK_SECONDS);
    let offset = 0;

    while (offset < input.length) {
      const available = segmentLimit - this.sampleCount;
      const take = Math.min(available, input.length - offset);
      this.chunks.push(new Float32Array(input.subarray(offset, offset + take)));
      this.sampleCount += take;
      offset += take;
      if (this.sampleCount >= segmentLimit) this.flushSegment();
    }

    if (this.pauseDetector?.process(input)) this.onTurnComplete?.();
  }

  private flushSegment(): void {
    if (this.sampleCount === 0) return;
    const sampleRate = this.sampleRate;
    const input = new Float32Array(this.sampleCount);
    let offset = 0;
    for (const chunk of this.chunks) {
      input.set(chunk, offset);
      offset += chunk.length;
    }
    this.chunks = [];
    this.sampleCount = 0;

    if (input.length < sampleRate / 4) return;
    const pcmBase64 = encodePcm16Base64(resampleTo16k(input, sampleRate));
    const index = ++this.segmentIndex;
    if (!this.onSegment) {
      this.transcriptions.push(Promise.reject(new Error("No local transcription handler is configured.")));
      return;
    }
    // Hand each segment to the local spool immediately. Only two segments may
    // be outstanding; pause microphone capture while the local worker catches up.
    this.pendingSegments += 1;
    this.updateBackpressure();
    const pending = this.onSegment(pcmBase64, index);
    const tracked = pending.finally(() => {
      this.pendingSegments = Math.max(0, this.pendingSegments - 1);
      this.updateBackpressure();
    });
    void tracked.catch(() => undefined);
    this.transcriptions.push(tracked);
  }

  private updateBackpressure(): void {
    if (!this.context || this.context.state === "closed" || this.stopped || this.disposed) return;
    if (this.pendingSegments >= MAX_PENDING_TRANSCRIPTION_SEGMENTS && this.context.state === "running") {
      void this.context.suspend().catch(() => undefined);
    } else if (this.pendingSegments < MAX_PENDING_TRANSCRIPTION_SEGMENTS && this.context.state === "suspended") {
      void this.context.resume().catch(() => undefined);
    }
  }

  private disconnectGraph(): void {
    if (this.processor) {
      this.processor.onprocessorerror = null;
      this.processor.port.onmessage = null;
      this.processor.port.close();
      this.processor.disconnect();
    }
    this.source?.disconnect();
    this.mute?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    if (this.context && this.context.state !== "closed") void this.context.close();
    this.processor = null;
    this.source = null;
    this.mute = null;
    this.stream = null;
    this.context = null;
    this.pauseDetector = null;
  }

  dispose(): void {
    this.disposed = true;
    this.stopped = true;
    this.disconnectGraph();
    this.chunks = [];
    this.sampleCount = 0;
    this.transcriptions = [];
    this.pendingSegments = 0;
    this.resolveWorkletFlush?.(new Error("Audio capture was cancelled."));
    this.resolveWorkletFlush = null;
    this.onTurnComplete = null;
    this.onSegment = null;
    this.onCaptureError = null;
  }
}
