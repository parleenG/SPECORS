import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";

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
  targetName: string | null;
};

const initialState: OverlayState = {
  voiceState: "idle",
  notice: "Ready when you are.",
  targetName: null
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

  useEffect(() => {
    if (!isTauri()) return;
    const overlayWindow = getCurrentWindow();
    const storageKey = "specors-overlay-position";
    let disposed = false;
    let unlistenMoved: (() => void) | undefined;

    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const position: unknown = JSON.parse(saved);
        if (
          typeof position === "object" && position !== null &&
          "x" in position && "y" in position &&
          Number.isInteger(position.x) && Number.isInteger(position.y) &&
          Math.abs(Number(position.x)) <= 10000 && Math.abs(Number(position.y)) <= 10000
        ) {
          void overlayWindow.setPosition(new PhysicalPosition(Number(position.x), Number(position.y))).catch(() => undefined);
        }
      }
    } catch {
      // Invalid or unavailable persisted position falls back to the centered window.
    }

    void overlayWindow.onMoved(({ payload }) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ x: payload.x, y: payload.y }));
      } catch {
        // Position persistence is best-effort; dragging remains available.
      }
    }).then((stop) => {
      if (disposed) stop();
      else unlistenMoved = stop;
    }).catch(() => undefined);

    return () => {
      disposed = true;
      unlistenMoved?.();
    };
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let stopOpen: (() => void) | undefined;
    let stopState: (() => void) | undefined;

    void listen<TargetSnapshot | null>("specors-overlay-open", (event) => {
      if (disposed) return;
      const target = event.payload;
      setState({
        voiceState: "listening",
        notice: "Starting local microphone capture…",
        targetName: target?.appName || target?.appId || null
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
      <div data-tauri-drag-region className={`overlay-card ${active ? "is-listening" : ""} ${processing ? "is-processing" : ""}`}>
        <div className="brand-mark" aria-hidden="true"><span /></div>
        <div className="overlay-copy">
          <div className="overlay-topline">
            <span className={`state-dot ${active ? "pulse" : ""}`} />
            <strong>{labels[state.voiceState]}</strong>
            <span className="separator">/</span>
            <span className="target-name">{state.targetName || "No target detected"}</span>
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
