import { describe, expect, it } from "vitest";
import { canStartWakePhraseStandby, type WakePhraseStartState } from "./wake-phrase-lifecycle";

const ready: WakePhraseStartState = {
  isDesktop: true,
  enabled: true,
  hasCapture: false,
  startInFlight: false,
  voiceIdle: true,
  hasVoiceCapture: false,
};

describe("canStartWakePhraseStandby", () => {
  it("allows a fresh enabled desktop standby start", () => {
    expect(canStartWakePhraseStandby(ready)).toBe(true);
  });

  it.each([
    ["non-desktop runtime", { isDesktop: false }],
    ["disabled preference", { enabled: false }],
    ["existing standby capture", { hasCapture: true }],
    ["startup already in flight", { startInFlight: true }],
    ["active voice session", { voiceIdle: false }],
    ["active voice capture", { hasVoiceCapture: true }],
  ])("rejects a start when %s", (_reason, change) => {
    expect(canStartWakePhraseStandby({ ...ready, ...change })).toBe(false);
  });

  it("allows a later retry after an earlier preflight rejection", () => {
    expect(canStartWakePhraseStandby({ ...ready, voiceIdle: false })).toBe(false);
    expect(canStartWakePhraseStandby(ready)).toBe(true);
  });
});
