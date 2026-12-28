const CAPTURE_BLOCK_SIZE = 4096;

class SpecorsCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(CAPTURE_BLOCK_SIZE);
    this.offset = 0;
    this.acceptingAudio = true;
    this.port.onmessage = (event) => {
      if (event.data?.type !== "flush") return;
      this.acceptingAudio = false;
      if (this.offset > 0) {
        const finalBlock = this.buffer.slice(0, this.offset);
        this.port.postMessage(finalBlock, [finalBlock.buffer]);
        this.offset = 0;
      }
      this.port.postMessage({ type: "flushed" });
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
        const available = CAPTURE_BLOCK_SIZE - this.offset;
        const count = Math.min(available, input.length - sourceOffset);
        this.buffer.set(input.subarray(sourceOffset, sourceOffset + count), this.offset);
        this.offset += count;
        sourceOffset += count;

        if (this.offset === CAPTURE_BLOCK_SIZE) {
          const completeBlock = this.buffer;
          this.buffer = new Float32Array(CAPTURE_BLOCK_SIZE);
          this.offset = 0;
          this.port.postMessage(completeBlock, [completeBlock.buffer]);
        }
      }
    }

    return true;
  }
}

registerProcessor("specors-capture-processor", SpecorsCaptureProcessor);
