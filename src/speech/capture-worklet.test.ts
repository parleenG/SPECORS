import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type PortMessage = Float32Array | { type: string };
type ProcessorPort = {
  onmessage: ((event: { data: { type: string } }) => void) | null;
  postMessage: (message: PortMessage) => void;
};

function createProcessorHarness() {
  const messages: PortMessage[] = [];
  let Processor: (new () => {
    port: ProcessorPort;
    process: (inputs: Float32Array[][], outputs: Float32Array[][]) => boolean;
  }) | undefined;

  class FakeAudioWorkletProcessor {
    port: ProcessorPort = {
      onmessage: null,
      postMessage: (message) => messages.push(message),
    };
  }

  const source = readFileSync(new URL("./capture-worklet.js", import.meta.url), "utf8");
  runInNewContext(source, {
    AudioWorkletProcessor: FakeAudioWorkletProcessor,
    Float32Array,
    registerProcessor: (_name: string, implementation: typeof Processor) => {
      Processor = implementation;
    },
  });

  if (!Processor) throw new Error("The capture worklet did not register a processor.");
  return { processor: new Processor(), messages };
}

describe("AudioWorklet capture processor", () => {
  it("emits complete 4096-sample blocks and outputs silence", () => {
    const { processor, messages } = createProcessorHarness();
    const input = new Float32Array(4096).fill(0.25);
    const output = new Float32Array(128).fill(1);

    expect(processor.process([[input]], [[output]])).toBe(true);
    expect(messages).toHaveLength(1);
    expect(Array.from(messages[0] as Float32Array)).toHaveLength(4096);
    expect(Array.from(output).every((sample) => sample === 0)).toBe(true);
  });

  it("flushes the final partial block before acknowledging stop", () => {
    const { processor, messages } = createProcessorHarness();
    const input = new Float32Array(777).fill(0.5);

    processor.process([[input]], [[new Float32Array(128)]]);
    processor.port.onmessage?.({ data: { type: "flush" } });

    expect(messages).toHaveLength(2);
    expect(Array.from(messages[0] as Float32Array)).toHaveLength(777);
    expect(messages[1]).toEqual({ type: "flushed" });
  });

  it("stops accepting samples after the flush handshake", () => {
    const { processor, messages } = createProcessorHarness();

    processor.port.onmessage?.({ data: { type: "flush" } });
    processor.process([[new Float32Array(4096).fill(0.5)]], [[new Float32Array(128)]]);

    expect(messages).toEqual([{ type: "flushed" }]);
  });

  it("splits input larger than one block without dropping samples", () => {
    const { processor, messages } = createProcessorHarness();
    const input = new Float32Array(9000).fill(0.125);

    processor.process([[input]], [[new Float32Array(128)]]);

    expect(messages).toHaveLength(2);
    expect((messages[0] as Float32Array).length).toBe(4096);
    expect((messages[1] as Float32Array).length).toBe(4096);

    processor.port.onmessage?.({ data: { type: "flush" } });
    expect((messages[2] as Float32Array).length).toBe(808);
    expect(messages[3]).toEqual({ type: "flushed" });
  });
});
