import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type VoiceState = "idle" | "listening" | "thinking" | "confirming" | "review";
type TargetSnapshot = {
  windowId: string | null;
  title: string;
  appId: string;
  appName: string | null;
  processId: number | null;
};
type OverlayState = {
  voiceState: VoiceState;
  notice: string;
  targetName: string;
};

const initialState: OverlayState = {
  voiceState: "idle",
  notice: "Ready when you are.",
  targetName: "No target detected"
};

const labels: Record<VoiceState, string> = {
  idle: "READY",
  listening: "LISTENING",
  thinking: "PROCESSING LOCALLY",
  confirming: "AWAITING APPROVAL",
  review: "REVIEW REQUIRED"
};

export default function Overlay() {
  const [state, setState] = useState<OverlayState>(initialState);
  const [hasTarget, setHasTarget] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let stopOpen: (() => void) | undefined;
    let stopState: (() => void) | undefined;

    void listen<TargetSnapshot | null>("specors-overlay-open", (event) => {
      if (disposed) return;
      const target = event.payload;
      setHasTarget(Boolean(target));
      setState({
        voiceState: "listening",
        notice: "Starting local microphone capture…",
        targetName: target?.appName || target?.appId || "No target detected"
      });
    }).then((stop) => { if (disposed) stop(); else stopOpen = stop; });

    void listen<OverlayState>("specors-overlay-state", (event) => {
      if (!disposed) setState(event.payload);
    }).then((stop) => { if (disposed) stop(); else stopState = stop; });

    return () => {
      disposed = true;
      stopOpen?.();
      stopState?.();
    };
  }, []);

  const active = state.voiceState === "listening";
  const processing = state.voiceState === "thinking";

  return (
    <main className="overlay-shell" aria-live="polite" aria-atomic="true">
      <div className={`overlay-card ${active ? "is-listening" : ""} ${processing ? "is-processing" : ""}`}>
        <div className="brand-mark" aria-hidden="true"><span /></div>
        <div className="overlay-copy">
          <div className="overlay-topline">
            <span className={`state-dot ${active ? "pulse" : ""}`} />
            <strong>{labels[state.voiceState]}</strong>
            <span className="separator">/</span>
            <span className="target-name">{hasTarget ? state.targetName : "SPECORS"}</span>
          </div>
          <p>{state.notice}</p>
        </div>
        <div className="voice-indicator" aria-hidden="true">
          {active ? <><i/><i/><i/><i/><i/><i/><i/></> : processing ? <span className="spinner" /> : <span className="ready-ring" />}
        </div>
        <div className="shortcut-hint">CTRL ⇧ SPACE · TOGGLE</div>
      </div>
    </main>
  );
}
