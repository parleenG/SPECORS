const WAKE_BLOCK_SIZE = 4096;

class SpecorsWakeCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(WAKE_BLOCK_SIZE);
    this.offset = 0;
    this.acceptingAudio = true;
    this.port.onmessage = (event) => {
      if (event.data?.type !== "stop") return;
      this.acceptingAudio = false;
      this.offset = 0;
      this.port.postMessage({ type: "stopped" });
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (output) {
      for (const channel of output) channel.fill(0);
    }

    const input = inputs[0]?.[0];
    if (this.acceptingAudio && input?.length) {
      let sourceOffset = 0;
      while (sourceOffset < input.length) {
        const available = WAKE_BLOCK_SIZE - this.offset;
        const count = Math.min(available, input.length - sourceOffset);
        this.buffer.set(input.subarray(sourceOffset, sourceOffset + count), this.offset);
        this.offset += count;
        sourceOffset += count;

        if (this.offset === WAKE_BLOCK_SIZE) {
          const block = this.buffer;
          this.buffer = new Float32Array(WAKE_BLOCK_SIZE);
          this.offset = 0;
          this.port.postMessage(block, [block.buffer]);
        }
      }
    }

    return true;
  }
}

registerProcessor("specors-wake-capture-processor", SpecorsWakeCaptureProcessor);
