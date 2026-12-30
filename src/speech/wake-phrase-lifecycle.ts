export type WakePhraseStartState = {
  isDesktop: boolean;
  enabled: boolean;
  hasCapture: boolean;
  startInFlight: boolean;
  voiceIdle: boolean;
  hasVoiceCapture: boolean;
};

/**
 * Pure preflight guard for standby startup. It must run before the caller
 * acquires its in-flight lock so every rejected start remains retryable.
 */
export function canStartWakePhraseStandby(state: WakePhraseStartState): boolean {
  return state.isDesktop
    && state.enabled
    && !state.hasCapture
    && !state.startInFlight
    && state.voiceIdle
    && !state.hasVoiceCapture;
}
