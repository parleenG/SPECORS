import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { preparePrompt, type PreparedPrompt } from "./intelligence/engine";
import { applySemanticSections, refineWithIndependentLocalVerifier, type LocalSemanticConfig } from "./intelligence/local-semantic";
import { MicrophoneCapture } from "./speech/capture";
import { canRequestHandoff, classifyApprovalResponse, stripApprovalControlPhrase } from "./speech/approval";
import { WakePhraseCapture } from "./speech/wake-phrase";
import { canStartWakePhraseStandby } from "./speech/wake-phrase-lifecycle";
import { VoiceDirector, type VoiceCue } from "./voice/voice-director";

type Screen = "welcome" | "setup" | "home";
type VoiceState = "idle" | "listening" | "thinking" | "confirming" | "review";
type Destination = "Cursor" | "VS Code" | "Windsurf" | "Other";
type SpeechModelStatus = { installed: boolean; sizeBytes: number | null };
type WakePhraseModelStatus = { installed: boolean; modelDirectory: string };
type VoiceEngineStatus = { installed: boolean; voiceId: string; speakerId: number; sampleRate: number; modelDirectory: string };
type SynthesizedSpeech = { audioBase64: string; mimeType: string; sampleRate: number; durationMs: number; voiceId: string };
type VoiceModelProgress = { phase: string; percent: number; message: string };
type TargetSnapshot = { windowId: string | null; title: string; appId: string; appName: string | null; processId: number | null };

const destinations: { name: Destination; detail: string; mark: string }[] = [
  { name: "Cursor", detail: "AI-first code editor", mark: "C" },
  { name: "VS Code", detail: "Visual Studio Code", mark: "V" },
  { name: "Windsurf", detail: "Agentic development editor", mark: "W" },
  { name: "Other", detail: "Choose this later", mark: "↗" },
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8"/></>,
    wave: <><path d="M3 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.1 1.9-1.8 1.8-1.9-1.1-.1-.1a7.7 7.7 0 0 1-1.7.7l-.5 2.1h-2.6l-.5-2.1a7.7 7.7 0 0 1-1.7-.7l-.1.1-1.9 1.1-1.8-1.8 1.1-1.9.1-.1a7.7 7.7 0 0 1-.7-1.7l-2.1-.5v-2.6l2.1-.5a7.7 7.7 0 0 1 .7-1.7l-.1-.1-1.1-1.9 1.8-1.8 1.9 1.1.1.1a7.7 7.7 0 0 1 1.7-.7l.5-2.1h2.6l.5 2.1a7.7 7.7 0 0 1 1.7.7l.1-.1 1.9-1.1 1.8 1.8-1.1 1.9-.1.1a7.7 7.7 0 0 1 .7 1.7l2.1.5v2.6l-2.1.5a7.7 7.7 0 0 1-.7 1.7Z"/></>,
    command: <><rect x="4" y="4" width="6" height="6" rx="2"/><rect x="14" y="4" width="6" height="6" rx="2"/><rect x="4" y="14" width="6" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/></>,
    cursor: <path d="m5 3 14 10-7 1-3 7L5 3Z"/>,
    shield: <><path d="M12 3 20 6v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6l8-3Z"/><path d="m9 12 2 2 4-4"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
  };
  return <svg {...common}>{paths[name] ?? paths.spark}</svg>;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={compact ? "brand brand-compact" : "brand"}>
    <div className="brand-symbol"><span /></div>
    <div><div className="brand-name">SPECORS</div>{!compact && <div className="brand-tag">SPEAK CLEAR. BUILD BETTER.</div>}</div>
  </div>;
}

function Waveform({ variant = "bars" }: { variant?: "bars" | "dots" }) {
  if (variant === "dots") return <div className="dot-wave" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 6) * 70}ms` }} />)}</div>;
  return <div className="bar-wave" aria-hidden="true">{Array.from({ length: 27 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</div>;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => localStorage.getItem("specors-onboarded") === "yes" ? "home" : "welcome");
  const [destination, setDestination] = useState<Destination>((localStorage.getItem("specors-destination") as Destination) || "Cursor");
  const [draft, setDraft] = useState("");
  const draftRef = useRef(draft);
  const [preparedPrompt, setPreparedPrompt] = useState<PreparedPrompt | null>(null);
  const [promptReviewConfirmed, setPromptReviewConfirmed] = useState(false);
  const promptReviewConfirmedRef = useRef(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [notice, setNotice] = useState("Your words stay yours. Nothing is inserted without your approval.");
  const [showSettings, setShowSettings] = useState(false);
  const settingsDialogRef = useRef<HTMLElement | null>(null);
  const [voiceFeedbackEnabled, setVoiceFeedbackEnabled] = useState(() => localStorage.getItem("specors-voice-feedback") !== "off");
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(() => localStorage.getItem("specors-voice-uri") || "");
  const [voiceRate, setVoiceRate] = useState(() => Number(localStorage.getItem("specors-voice-rate") || "0.96"));
  const [voicePitch, setVoicePitch] = useState(() => Number(localStorage.getItem("specors-voice-pitch") || "0.92"));
  const [voiceVolume, setVoiceVolume] = useState(() => Number(localStorage.getItem("specors-voice-volume") || "0.85"));
  const [speechModel, setSpeechModel] = useState<SpeechModelStatus>({ installed: false, sizeBytes: null });
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngineStatus>({ installed: false, voiceId: "bm_george", speakerId: 9, sampleRate: 24000, modelDirectory: "models/kokoro-en-v0_19" });
  const [voiceInstallProgress, setVoiceInstallProgress] = useState<VoiceModelProgress | null>(null);
  const [isInstallingVoiceModel, setIsInstallingVoiceModel] = useState(false);
  const nativeVoiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeVoiceRequestRef = useRef(0);
  const speechFinishRef = useRef<(() => void) | null>(null);
  const voiceDirectorRef = useRef(new VoiceDirector());
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  const [wakePhraseEnabled, setWakePhraseEnabled] = useState(() => localStorage.getItem("specors-wake-phrase-enabled") === "on");
  const [wakePhraseModel, setWakePhraseModel] = useState<WakePhraseModelStatus>({ installed: false, modelDirectory: "" });
  const [wakePhraseStatus, setWakePhraseStatus] = useState<"off" | "armed" | "starting" | "error">("off");
  const [isDownloadingWakeModel, setIsDownloadingWakeModel] = useState(false);
  const [semanticEnabled, setSemanticEnabled] = useState(() => localStorage.getItem("specors-semantic-enabled") === "on");
  const [semanticUrl, setSemanticUrl] = useState(() => localStorage.getItem("specors-local-model-url") || "http://127.0.0.1:1234");
  const [engineerModel, setEngineerModel] = useState(() => localStorage.getItem("specors-engineer-model") || "");
  const [verifierModel, setVerifierModel] = useState(() => localStorage.getItem("specors-verifier-model") || "");
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [modelDiscoveryMessage, setModelDiscoveryMessage] = useState("");
  const [isDiscoveringModels, setIsDiscoveringModels] = useState(false);
  const [clarificationAnswer, setClarificationAnswer] = useState("");
  const [activeTarget, setActiveTarget] = useState<TargetSnapshot | null>(null);
  const activeTargetRef = useRef<TargetSnapshot | null>(null);
  const preparedPromptRef = useRef<PreparedPrompt | null>(null);
  const captureRef = useRef<MicrophoneCapture | null>(null);
  const wakeCaptureRef = useRef<WakePhraseCapture | null>(null);
  const wakeStartInFlightRef = useRef(false);
  const wakeStartGenerationRef = useRef(0);
  const wakePhraseEnabledRef = useRef(wakePhraseEnabled);
  const sessionGenerationRef = useRef(0);
  const transcriptionChainRef = useRef<Promise<void>>(Promise.resolve());
  const speechModelRef = useRef(speechModel);
  const voiceStateRef = useRef(voiceState);
  const captureModeRef = useRef<"request" | "approval">("request");

  useEffect(() => { speechModelRef.current = speechModel; }, [speechModel]);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const refreshVoices = () => setAvailableVoices(window.speechSynthesis.getVoices());
    refreshVoices();
    window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", refreshVoices);
  }, []);
  useEffect(() => { localStorage.setItem("specors-voice-uri", selectedVoiceURI); }, [selectedVoiceURI]);
  useEffect(() => { localStorage.setItem("specors-voice-rate", String(voiceRate)); }, [voiceRate]);
  useEffect(() => { localStorage.setItem("specors-voice-pitch", String(voicePitch)); }, [voicePitch]);
  useEffect(() => { localStorage.setItem("specors-voice-volume", String(voiceVolume)); }, [voiceVolume]);
  useEffect(() => { wakePhraseEnabledRef.current = wakePhraseEnabled; }, [wakePhraseEnabled]);
  useEffect(() => { voiceStateRef.current = voiceState; }, [voiceState]);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { activeTargetRef.current = activeTarget; }, [activeTarget]);
  useEffect(() => { preparedPromptRef.current = preparedPrompt; }, [preparedPrompt]);

  useEffect(() => {
    if (!showSettings) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = settingsDialogRef.current;
    const getFocusable = () => dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter((element) => element.getAttribute("aria-hidden") !== "true")
      : [];

    getFocusable()[0]?.focus();

    const handleDialogKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowSettings(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleDialogKeys);
    return () => {
      window.removeEventListener("keydown", handleDialogKeys);
      previousFocus?.focus();
    };
  }, [showSettings]);

  useEffect(() => {
    if (!isTauri()) return;
    void emitTo("overlay", "specors-overlay-state", {
      voiceState,
      notice,
      targetName: activeTarget?.appName || activeTarget?.appId || null
    }).catch(() => {
      // The overlay can be unavailable during startup or after dismissal.
    });
  }, [voiceState, notice, activeTarget, destination]);

  useEffect(() => { localStorage.setItem("specors-destination", destination); }, [destination]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let unlistenActivate: (() => void) | undefined;
    let unlistenDismiss: (() => void) | undefined;
    let unlistenVoiceModel: (() => void) | undefined;

    void listen<VoiceModelProgress>("voice-model-install-progress", (event) => { if (!disposed) setVoiceInstallProgress(event.payload); })
      .then((stop) => { if (disposed) stop(); else unlistenVoiceModel = stop; })
      .catch(() => { if (!disposed) setNotice("Dedicated voice installation progress is unavailable."); });
    void listen<number>("speech-model-progress", (event) => setModelProgress(event.payload))
      .then((stop) => { if (disposed) stop(); else unlisten = stop; })
      .catch(() => { if (!disposed) setNotice("Model download progress is unavailable."); });
    void listen<TargetSnapshot | null>("specors-activate", (event) => {
      if (!disposed) {
        voiceDirectorRef.current.reset();
        const sessionGeneration = ++sessionGenerationRef.current;
        activeTargetRef.current = event.payload;
        setActiveTarget(event.payload);
        setScreen("home");
        void stopWakePhraseStandby().finally(() => {
          window.setTimeout(() => {
            if (sessionGenerationRef.current === sessionGeneration) void startCapture();
          }, 120);
        });
      }
    }).then((stop) => { if (disposed) stop(); else unlistenActivate = stop; })
      .catch(() => { if (!disposed) setNotice("Desktop activation events are unavailable."); });
    void listen("specors-dismiss", () => {
      if (disposed) return;
      sessionGenerationRef.current += 1;
      captureRef.current?.dispose();
      captureRef.current = null;
      voiceDirectorRef.current.cancelPending();
      stopVoicePlayback();
      captureModeRef.current = "request";
      voiceStateRef.current = "idle";
      setVoiceState("idle");
      setNotice("Session dismissed. Your draft is preserved.");
      if (wakePhraseEnabledRef.current) window.setTimeout(() => void startWakePhraseStandby(), 500);
    }).then((stop) => { if (disposed) stop(); else unlistenDismiss = stop; })
      .catch(() => { if (!disposed) setNotice("Session dismissal event is unavailable."); });
    void invoke<VoiceEngineStatus>("voice_engine_status")
      .then((status) => { if (!disposed) setVoiceEngine(status); })
      .catch(() => { if (!disposed) setNotice("Dedicated local voice status is unavailable."); });
    void invoke<SpeechModelStatus>("speech_model_status")
      .then((status) => { if (!disposed) setSpeechModel(status); })
      .catch(() => { if (!disposed) setNotice("Offline voice model status is unavailable."); });
    void invoke<WakePhraseModelStatus>("wake_phrase_model_status")
      .then((status) => {
        if (disposed) return;
        setWakePhraseModel(status);
        if (status.installed && wakePhraseEnabledRef.current) {
          window.setTimeout(() => { if (!disposed) void startWakePhraseStandby(); }, 600);
        }
      })
      .catch(() => { if (!disposed) setWakePhraseStatus("error"); });

    return () => {
      disposed = true;
      unlisten?.();
      unlistenActivate?.();
      unlistenDismiss?.();
      unlistenVoiceModel?.();
      captureRef.current?.dispose();
      captureRef.current = null;
      void stopWakePhraseStandby();
    };
  }, []);

  const stateLabel = useMemo(() => ({
    idle: "Ready when you are",
    listening: "Listening locally · pause completes transcription for review",
    thinking: "Transcribing on this device",
    confirming: "Waiting for your permission to insert",
    review: "Prompt prepared · review and confirm before handoff",
  }[voiceState]), [voiceState]);

  function stopVoicePlayback() {
    nativeVoiceRequestRef.current += 1;
    window.speechSynthesis?.cancel();
    nativeVoiceAudioRef.current?.pause();
    nativeVoiceAudioRef.current = null;
    const finish = speechFinishRef.current;
    speechFinishRef.current = null;
    finish?.();
  }

  function speakCue(cue: VoiceCue): Promise<void> {
    return voiceDirectorRef.current.enqueue(cue, (message) => speakStatus(message));
  }

  function speakStatus(message: string): Promise<void> {
    if (!voiceFeedbackEnabled || typeof window === "undefined") return Promise.resolve();
    stopVoicePlayback();
    const requestId = nativeVoiceRequestRef.current;

    return (async () => {
      if (isTauri() && voiceEngine.installed) {
        try {
          const speech = await invoke<SynthesizedSpeech>("synthesize_local_voice", {
            text: message, speed: voiceRate, speakerId: voiceEngine.speakerId
          });
          if (requestId !== nativeVoiceRequestRef.current || !voiceFeedbackEnabled) return;
          const audio = new Audio("data:" + speech.mimeType + ";base64," + speech.audioBase64);
          audio.volume = voiceVolume;
          nativeVoiceAudioRef.current = audio;
          await new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              if (speechFinishRef.current === finish) speechFinishRef.current = null;
              if (nativeVoiceAudioRef.current === audio) nativeVoiceAudioRef.current = null;
              resolve();
            };
            speechFinishRef.current = finish;
            audio.onended = finish;
            audio.onerror = finish;
            void audio.play().catch(finish);
          });
          return;
        } catch (error) {
          setNotice(typeof error === "string" ? error : "Dedicated voice playback failed; using the installed local system voice.");
        }
      }
      if (requestId !== nativeVoiceRequestRef.current || !voiceFeedbackEnabled) return;
      if (!("speechSynthesis" in window)) return;
      const localVoices = window.speechSynthesis.getVoices().filter((voice) => voice.localService);
      const selectedVoice = localVoices.find((voice) => voice.voiceURI === selectedVoiceURI);
      const britishVoice = localVoices.find((voice) => voice.lang.toLowerCase() === "en-gb" && /george|daniel|ryan|oliver|male/i.test(voice.name))
        ?? localVoices.find((voice) => voice.lang.toLowerCase() === "en-gb");
      const localVoice = selectedVoice ?? britishVoice
        ?? localVoices.find((voice) => voice.lang.toLowerCase().startsWith(navigator.language.toLowerCase().split("-")[0]))
        ?? localVoices[0];
      if (!localVoice) return;
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.voice = localVoice;
      utterance.rate = voiceRate;
      utterance.pitch = voicePitch;
      utterance.volume = voiceVolume;
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (speechFinishRef.current === finish) speechFinishRef.current = null;
          resolve();
        };
        speechFinishRef.current = finish;
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      });
    })();
  }

  function finishSetup() {
    localStorage.setItem("specors-onboarded", "yes");
    setScreen("home");
  }

  async function installDedicatedVoiceModel() {
    if (isInstallingVoiceModel || !isTauri()) {
      if (!isTauri()) setNotice("Dedicated voice installation is available in the desktop app.");
      return;
    }
    setIsInstallingVoiceModel(true);
    setVoiceInstallProgress({ phase: "download", percent: 0, message: "Preparing the official Kokoro model download…" });
    setNotice("Installing the dedicated SPECORS voice. The one-time download is approximately 320 MB.");
    try {
      const status = await invoke<VoiceEngineStatus>("install_local_voice_model");
      setVoiceEngine(status);
      setVoiceInstallProgress({ phase: "complete", percent: 100, message: "George is installed and ready for local speech." });
      setNotice("Dedicated SPECORS voice installed. Speech generation will now run locally.");
    } catch (error) {
      setVoiceInstallProgress(null);
      setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "Dedicated voice installation failed. No incomplete model was activated.");
    } finally {
      setIsInstallingVoiceModel(false);
    }
  }

  async function downloadVoiceModel() {
    if (isDownloadingModel) return;
    if (!isTauri()) {
      setNotice("Offline voice model downloads are available in the installed desktop app.");
      return;
    }
    setIsDownloadingModel(true);
    setModelProgress(0);
    setNotice("Downloading the 78 MB multilingual voice model. This happens once.");
    try {
      await invoke("download_speech_model");
      const status = await invoke<SpeechModelStatus>("speech_model_status");
      setSpeechModel(status);
      setModelProgress(null);
      setNotice("Offline voice model ready. Microphone audio stays on this device.");
    } catch (error) {
      setModelProgress(null);
      setNotice(typeof error === "string" ? error : "The voice model download failed. You can retry when you are online.");
    } finally {
      setIsDownloadingModel(false);
    }
  }


  async function downloadWakePhraseModel() {
    if (isDownloadingWakeModel || !isTauri()) return;
    setIsDownloadingWakeModel(true);
    setNotice("Downloading the English wake phrase model. It is installed locally and verified before use.");
    try {
      await invoke("download_wake_phrase_model");
      const status = await invoke<WakePhraseModelStatus>("wake_phrase_model_status");
      setWakePhraseModel(status);
      setNotice("English wake phrase model installed. Enable standby listening when you are ready.");
    } catch (error) {
      setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "The wake phrase model could not be installed.");
    } finally {
      setIsDownloadingWakeModel(false);
    }
  }

  async function stopWakePhraseStandby() {
    // Invalidate any startup currently waiting on native model or microphone
    // initialization so expected cancellation is not treated as a device error.
    wakeStartGenerationRef.current += 1;
    const capture = wakeCaptureRef.current;
    wakeCaptureRef.current = null;
    if (capture) await capture.dispose();
    else if (isTauri()) await invoke("stop_wake_phrase_spotter").catch(() => undefined);
    setWakePhraseStatus("off");
  }

  async function startWakePhraseStandby() {
    if (!canStartWakePhraseStandby({
      isDesktop: isTauri(),
      enabled: wakePhraseEnabledRef.current,
      hasCapture: Boolean(wakeCaptureRef.current),
      startInFlight: wakeStartInFlightRef.current,
      voiceIdle: voiceStateRef.current === "idle",
      hasVoiceCapture: Boolean(captureRef.current),
    })) return;
    // Keep every early-return condition above the in-flight lock so retries
    // remain possible after a session ends or the model becomes available.
    if (!wakePhraseModel.installed) {
      setWakePhraseStatus("error");
      setNotice("Install the English wake phrase model before enabling standby listening.");
      return;
    }

    wakeStartInFlightRef.current = true;
    const startGeneration = ++wakeStartGenerationRef.current;
    voiceDirectorRef.current.cancelPending();
    stopVoicePlayback();
    setWakePhraseStatus("starting");
    try {
      await invoke("start_wake_phrase_spotter");
      // The preference or voice session may have changed while native model
      // initialization was in flight. Never open the standby microphone late.
      if (startGeneration !== wakeStartGenerationRef.current || !wakePhraseEnabledRef.current || voiceStateRef.current !== "idle" || captureRef.current) {
        await invoke("stop_wake_phrase_spotter").catch(() => undefined);
        return;
      }
      const capture = new WakePhraseCapture({
        onWakePhrase: () => {
          if (wakeCaptureRef.current === capture) wakeCaptureRef.current = null;
          setWakePhraseStatus("off");
          setNotice("Wake phrase detected. Opening SPECORS and starting your normal voice session.");
          void invoke("activate_from_wake_phrase").catch((error) => {
            setNotice(typeof error === "string" ? error : "Could not activate SPECORS from the wake phrase.");
            if (wakePhraseEnabledRef.current) window.setTimeout(() => void startWakePhraseStandby(), 800);
          });
        },
        onError: (error) => {
          if (wakeCaptureRef.current === capture) wakeCaptureRef.current = null;
          wakePhraseEnabledRef.current = false;
          setWakePhraseEnabled(false);
          localStorage.setItem("specors-wake-phrase-enabled", "off");
          setWakePhraseStatus("error");
          setNotice(error.message);
        },
      });
      wakeCaptureRef.current = capture;
      await capture.start();
      if (startGeneration !== wakeStartGenerationRef.current || wakeCaptureRef.current !== capture || !wakePhraseEnabledRef.current) {
        await capture.dispose();
        return;
      }
      setWakePhraseStatus("armed");
      setNotice("Hey Spec standby is active. Audio is processed locally and is not recorded or transcribed.");
    } catch (error) {
      await invoke("stop_wake_phrase_spotter").catch(() => undefined);
      wakeCaptureRef.current = null;
      if (startGeneration !== wakeStartGenerationRef.current) {
        setWakePhraseStatus("off");
        return;
      }
      wakePhraseEnabledRef.current = false;
      setWakePhraseEnabled(false);
      localStorage.setItem("specors-wake-phrase-enabled", "off");
      setWakePhraseStatus("error");
      setNotice(error instanceof Error ? error.message : "Microphone access or local wake detection could not start.");
    } finally {
      wakeStartInFlightRef.current = false;
    }
  }

  async function setWakePhrasePreference(enabled: boolean) {
    if (!enabled) {
      wakePhraseEnabledRef.current = false;
      setWakePhraseEnabled(false);
      localStorage.setItem("specors-wake-phrase-enabled", "off");
      await stopWakePhraseStandby();
      setNotice("Wake phrase standby is off. The microphone has been released.");
      return;
    }
    if (!wakePhraseModel.installed) {
      setNotice("Download the English wake phrase model before enabling standby listening.");
      return;
    }
    wakePhraseEnabledRef.current = true;
    setWakePhraseEnabled(true);
    localStorage.setItem("specors-wake-phrase-enabled", "on");
    await startWakePhraseStandby();
  }

  async function stopCapture() {
    const capture = captureRef.current;
    if (!capture) return;
    const sessionGeneration = sessionGenerationRef.current;
    captureRef.current = null;
    setVoiceState("thinking");
    setNotice("Transcribing locally. Your recording is not uploaded.");
    try {
      const transcriptParts = await capture.stop();
      // Dismissal invalidates any transcription still in flight. Never mutate
      // the draft, restart capture, or initiate insertion for a stale session.
      if (sessionGenerationRef.current !== sessionGeneration) return;
      const transcript = transcriptParts.join(" ").trim();
      if (captureModeRef.current === "approval") {
        const approval = classifyApprovalResponse(transcript);
        if (approval === "approve") {
          captureModeRef.current = "request";
          if (!promptReviewConfirmedRef.current) {
            setVoiceState("review");
            setNotice("The prompt changed after review. Please review it again before requesting approval.");
            return;
          }
          const target = activeTargetRef.current;
          const prompt = preparedPromptRef.current;
          if (target && prompt && isTauri()) {
            try {
              await invoke("insert_approved_text", {
                snapshot: target,
                text: prompt.prompt,
                approved: true,
              });
              setVoiceState("review");
              setNotice("Prompt typed into the previously focused window. SPECORS did not submit it; review it and press Send yourself.");
              speakCue({ type: "prompt-typed", destination: target.appName || target.appId });
            } catch (error) {
              setVoiceState("review");
              setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "Safe insertion could not be verified. Your prompt remains here; use Copy prepared prompt if you want the fallback.");
              speakCue({ type: "insertion-failed" });
            }
          } else {
            setVoiceState("review");
            setNotice("No external target was captured. Copying the prepared prompt as the approved standalone handoff.");
            await copyRequest();
          }
        } else if (approval === "decline") {
          captureModeRef.current = "request";
          const additionalSpeech = stripApprovalControlPhrase(transcript);
          if (additionalSpeech) {
            const combinedDraft = [draftRef.current.trim(), additionalSpeech].filter(Boolean).join(" ");
            draftRef.current = combinedDraft;
            setDraft(combinedDraft);
          }
          setVoiceState("idle");
          voiceStateRef.current = "idle";
          setNotice("Of course. Keep speaking whenever you're ready.");
          void startCapture();
        } else {
          const combinedDraft = [draftRef.current.trim(), transcript].filter(Boolean).join(" ");
          draftRef.current = combinedDraft;
          setDraft(combinedDraft);
          captureModeRef.current = "request";
          setVoiceState("idle");
          voiceStateRef.current = "idle";
          setNotice("I didn't treat that as approval. I've kept what you said; continue whenever you're ready.");
          void startCapture();
        }
        return;
      }
      const combinedDraft = [draftRef.current.trim(), transcript].filter(Boolean).join(" ");
      draftRef.current = combinedDraft;
      setDraft(combinedDraft);
      const result = await prepareRequest(combinedDraft);
      preparedPromptRef.current = result;
      setPreparedPrompt(result);
      setPromptReviewConfirmed(false); promptReviewConfirmedRef.current = false;
      setVoiceState("review");
      if (result.analysis.clarifications.length > 0 || !result.analysis.isActionable || !result.fidelity.passed) {
        setNotice("A clarification or fidelity issue needs your attention. Review the request before any handoff.");
        speakCue({ type: "clarification-needed" });
      } else {
        setNotice("Prompt prepared. Review and edit it in the main workspace, then explicitly confirm before handoff.");
        speakCue({ type: "prompt-ready", needsClarification: false });
      }
    } catch (error) {
      // A failed flush/transcription must never leave the microphone active.
      // stopCapture has already detached this instance from captureRef, so
      // dispose it explicitly on every unsuccessful shutdown path.
      capture.dispose();
      if (sessionGenerationRef.current !== sessionGeneration) return;
      setVoiceState("idle");
      voiceStateRef.current = "idle";
      setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "Transcription failed. Your typed draft has been preserved.");
    }
  }

  async function startCapture() {
    voiceDirectorRef.current.cancelPending();
    stopVoicePlayback();
    if (!isTauri()) {
      setNotice("Live voice capture is available in the installed desktop app.");
      return;
    }
    if (!speechModelRef.current.installed) {      setNotice("Install the offline voice model below before starting voice capture.");
      return;
    }
    if (captureRef.current || voiceStateRef.current === "thinking") return;

    const capture = new MicrophoneCapture();
    captureRef.current = capture;
    setNotice("Waiting for microphone permission…");
    try {
      await capture.start(
        () => {
          if (captureRef.current === capture) void stopCapture();
        },
        async (pcmBase64, index) => {
          setNotice(`Saving local audio · segment ${index}`);
          const spoolId = await invoke<string>("spool_audio_segment", { pcmBase64 });
          const transcription = transcriptionChainRef.current.then(() =>
            invoke<string>("transcribe_spooled_audio", { spoolId })
          );
          transcriptionChainRef.current = transcription.then(() => undefined, () => undefined);
          return transcription;
        },
        (error) => {
          if (captureRef.current !== capture) return;
          captureRef.current = null;
          capture.dispose();
          voiceStateRef.current = "idle";
          setVoiceState("idle");
          setNotice(error.message);
        },
      );
      if (captureRef.current !== capture) {
        capture.dispose();
        return;
      }
      setVoiceState("listening");
      setNotice("Listening locally. Take your time; I'll ask before preparing the handoff.");
    } catch (error) {
      capture.dispose();
      if (captureRef.current === capture) captureRef.current = null;
      setVoiceState("idle");
      setNotice(error instanceof Error ? error.message : "Microphone access was not available.");
    }
  }

  function askForApproval() {
    const prompt = preparedPromptRef.current;
    if (!prompt || !canRequestHandoff({ reviewConfirmed: promptReviewConfirmedRef.current, fidelityPassed: prompt.fidelity.passed, actionable: prompt.analysis.isActionable, clarificationCount: prompt.analysis.clarifications.length })) {
      setNotice("Review the prepared prompt, resolve any clarification, and confirm it before requesting handoff approval.");
      return;
    }
    const target = activeTargetRef.current;
    const targetName = target?.appName || target?.appId || destination;
    const cue: VoiceCue = {
      type: "approval-requested",
      destination: targetName,
      targetAvailable: Boolean(target),
    };
    setNotice(target
      ? `Review complete. Say “yes” to type the approved prompt into the focused ${targetName} window, or “not yet” to continue speaking. SPECORS will not press Send.`
      : "Review complete. No external target is verified. Say “yes” to copy the prepared prompt, or “not yet” to continue speaking.");
    captureModeRef.current = "approval";
    voiceStateRef.current = "confirming";
    setVoiceState("confirming");
    void speakCue(cue).finally(() => {
      if (voiceStateRef.current === "confirming") void startCapture();
    });
  }

  function toggleCapture() {
    if (voiceState === "listening" && captureRef.current) void stopCapture();
    else if (voiceState !== "thinking") void startCapture();
  }

  async function discoverLocalModels() {
    if (!isTauri()) {
      setModelDiscoveryMessage("Model discovery is available in the desktop app.");
      return;
    }
    setIsDiscoveringModels(true);
    setModelDiscoveryMessage("Checking the local model server…");
    try {
      const models = await invoke<string[]>("local_semantic_list_models", { request: { baseUrl: semanticUrl } });
      setLocalModels(models);
      const selectedEngineer = engineerModel && models.includes(engineerModel) ? engineerModel : models[0] || "";
      const selectedVerifier = verifierModel && models.includes(verifierModel) && verifierModel !== selectedEngineer
        ? verifierModel : models.find((model) => model !== selectedEngineer) || "";
      if (engineerModel !== selectedEngineer) { setEngineerModel(selectedEngineer); localStorage.setItem("specors-engineer-model", selectedEngineer); }
      if (verifierModel !== selectedVerifier) { setVerifierModel(selectedVerifier); localStorage.setItem("specors-verifier-model", selectedVerifier); }
      setModelDiscoveryMessage(`${models.length} local model${models.length === 1 ? "" : "s"} found. Select two different models.`);
    } catch (error) {
      setLocalModels([]);
      setModelDiscoveryMessage(error instanceof Error ? error.message : String(error));
    } finally { setIsDiscoveringModels(false); }
  }

  async function prepareRequest(input: string): Promise<PreparedPrompt> {
    const deterministic = preparePrompt(input);
    if (!semanticEnabled || !isTauri() || !deterministic.analysis.isActionable || !deterministic.fidelity.passed) return deterministic;
    const config: LocalSemanticConfig = { baseUrl: semanticUrl, engineerModel, verifierModel };
    const refined = await refineWithIndependentLocalVerifier(deterministic.analysis, config);
    if (refined.status === "ready") {
      return { ...applySemanticSections(deterministic, refined.sections), semanticRefinement: { status: "applied" } };
    }
    return { ...deterministic, semanticRefinement: { status: "fallback", reason: refined.reason } };
  }

  async function prepareDraft() {
    if (!draft.trim()) {
      setNotice("Write a request first, then prepare it.");
      return;
    }
    const result = await prepareRequest(draft);
    preparedPromptRef.current = result;
    setPreparedPrompt(result);
    setPromptReviewConfirmed(false);
    promptReviewConfirmedRef.current = false;
    const needsClarification = result.analysis.clarifications.length > 0;
    setNotice(needsClarification
      ? "A clarification is needed before this request is ready."
      : result.semanticRefinement?.status === "fallback"
        ? `Local semantic refinement unavailable (${result.semanticRefinement.reason}). This is the deterministic source-grounded prompt, not a model rewrite.`
        : result.semanticRefinement?.status === "applied"
          ? "Local semantic rewrite verified. Review the prepared prompt; nothing is transferred automatically."
          : "Review the structured prompt below. Nothing is transferred automatically.");
    speakCue({ type: "prompt-ready", needsClarification });
  }

  async function applyClarificationAnswer() {
    const current = preparedPromptRef.current;
    const answer = clarificationAnswer.trim();
    if (!current || !answer || current.analysis.clarifications.length === 0) return;
    // Add the answer as context before the original request; never make the user rewrite it.
    const combined = "Context supplied by the user: " + answer + ".\n" + current.original;
    draftRef.current = combined;
    setDraft(combined);
    setClarificationAnswer("");
    const result = await prepareRequest(combined);
    preparedPromptRef.current = result;
    setPreparedPrompt(result);
    setPromptReviewConfirmed(false);
    promptReviewConfirmedRef.current = false;
    setNotice(result.analysis.clarifications.length
      ? "One material detail is still unclear. Answer the focused question below; your original request is preserved."
      : result.semanticRefinement?.status === "fallback"
        ? `Clarification incorporated, but semantic refinement is unavailable (${result.semanticRefinement.reason}). Review the deterministic source-grounded prompt.`
        : result.semanticRefinement?.status === "applied"
          ? "Clarification incorporated and the local semantic rewrite passed verification. Review the updated technical brief."
          : "Clarification incorporated. Review the updated technical brief.");
    if (result.analysis.clarifications.length > 0) speakCue({ type: "clarification-needed" });
    else speakCue({ type: "prompt-ready", needsClarification: false });
  }

  async function copyRequest() {
    const prompt = preparedPromptRef.current;
    if (!prompt || !canRequestHandoff({ reviewConfirmed: promptReviewConfirmedRef.current, fidelityPassed: prompt.fidelity.passed, actionable: prompt.analysis.isActionable, clarificationCount: prompt.analysis.clarifications.length })) {
      setNotice("Prepare a clear request and resolve its clarifications before copying.");
      return;
    }
    if (!promptReviewConfirmedRef.current) {
      setNotice("Review the prepared prompt and confirm that it preserves your request before copying.");
      return;
    }
    try {
      if (isTauri()) await writeText(prompt.prompt);
      else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(prompt.prompt);
      else throw new Error("Clipboard unavailable");
      setNotice("Prepared prompt copied. Review it in your coding app before submitting.");
      speakCue({ type: "prompt-copied" });
    } catch {
      setNotice("Couldn't access the clipboard. Your request is still safe in this window.");
    }
  }

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className="app-topbar" data-tauri-drag-region>
        <Brand />
        <div className="topbar-right">
          <span className="build-label"><i /> DESKTOP COMPANION</span>
          <button className="icon-button" aria-label="Open preferences" onClick={() => setShowSettings(true)}><Icon name="settings" /></button>
        </div>
      </header>

      {screen === "welcome" && <section className="welcome-screen">
        <div className="welcome-copy">
          <div className="overline"><span /> A BETTER WAY TO BRIEF YOUR CODING AI</div>
          <h1>Your idea,<br /><em>without the friction.</em></h1>
          <p className="welcome-lede">Speak the way you think. SPECORS turns your rough idea into clear instructions for the coding app you're already using.</p>
          <div className="welcome-points">
            <div><span className="point-icon"><Icon name="wave" size={16}/></span><span><b>Speak naturally</b><small>No special commands or prompt formulas.</small></span></div>
            <div><span className="point-icon"><Icon name="spark" size={16}/></span><span><b>Keep your meaning</b><small>Your intention stays in control. Always.</small></span></div>
            <div><span className="point-icon"><Icon name="command" size={16}/></span><span><b>Stay in your workflow</b><small>Designed to work beside your coding app.</small></span></div>
          </div>
          <button className="primary-button" onClick={() => setScreen("setup")}>Set up SPECORS <Icon name="arrow" size={17}/></button>
          <div className="welcome-footnote"><Icon name="shield" size={14}/> No account needed to explore the desktop preview.</div>
        </div>
        <div className="welcome-visual">
          <div className="visual-orbit orbit-a"/><div className="visual-orbit orbit-b"/>
          <div className="visual-core"><div className="core-inner"><Icon name="mic" size={34}/></div></div>
          <div className="visual-wave"><Waveform variant="bars"/></div>
          <div className="visual-caption"><span className="live-dot"/> YOUR VOICE. YOUR INTENTION.</div>
          <div className="visual-card card-top"><span className="mini-icon"><Icon name="wave" size={14}/></span><span><b>Natural input</b><small>Talk it out, or type it in</small></span></div>
          <div className="visual-card card-bottom"><span className="mini-icon"><Icon name="check" size={14}/></span><span><b>You approve every handoff</b><small>Nothing gets sent for you</small></span></div>
        </div>
      </section>}

      {screen === "setup" && <section className="setup-screen">
        <div className="setup-progress"><span className="progress-active"/><span className="progress-active"/><span/></div>
        <div className="setup-kicker">QUICK SETUP · 01 OF 01</div>
        <h1>Where do you<br /><em>build things?</em></h1>
        <p className="setup-intro">Choose the coding app you use most. You can change this any time.</p>
        <div className="destination-grid">
          {destinations.map((item) => <button key={item.name} className={destination === item.name ? "destination-card selected" : "destination-card"} onClick={() => setDestination(item.name)}>
            <span className={`destination-mark mark-${item.name.toLowerCase().replace(/[^a-z]/g, "")}`}>{item.mark}</span>
            <span className="destination-copy"><b>{item.name}</b><small>{item.detail}</small></span>
            <span className="destination-check">{destination === item.name && <Icon name="check" size={14}/>}</span>
          </button>)}
        </div>
        <div className="setup-note"><Icon name="shield" size={15}/> Your preferred app is a hint only. SPECORS targets the external window captured at activation; it verifies the window, not the editor's internal prompt field.</div>
        <div className="setup-actions"><button className="text-button" onClick={() => setScreen("welcome")}>Back</button><button className="primary-button" onClick={finishSetup}>Open SPECORS <Icon name="arrow" size={17}/></button></div>
      </section>}

      {screen === "home" && <section className="home-screen">
        <div className="home-heading">
          <div><div className="overline"><span/> YOUR DESKTOP COMPANION</div><h1>What are we<br/><em>working on?</em></h1><p>Say it simply. We'll help you make it clear.</p></div>
          <div className="app-context"><span className="context-label">YOUR PREFERRED APP</span><div className="context-value"><span className="context-mark">{destinations.find((d) => d.name === destination)?.mark}</span><b>{destination}</b><span className="context-pending">Preference saved</span></div></div>
        </div>

        <div className={`voice-stage voice-${voiceState}`}>
          <div className="stage-glow"/>
          <div className="floating-pill">
            <div className="pill-leading"><span className="pill-status"/><span className="pill-brand">SPECORS</span></div>
            <div className="pill-center">
              {voiceState === "idle" ? <><span className="pill-hint">Start speaking</span><Waveform variant="dots"/></> :
                voiceState === "listening" ? <><span className="pill-hint accent-text">Listening to your idea</span><Waveform variant="bars"/></> :
                voiceState === "thinking" ? <><span className="pill-hint accent-text">Transcribing locally</span><span className="thinking-dots"><i/><i/><i/></span></> :
                voiceState === "confirming" ? <><span className="pill-hint accent-text">May I insert it for you?</span><Icon name="check" size={17}/></> :
                <><span className="pill-hint accent-text">Transcript ready</span><Icon name="check" size={17}/></>}
            </div>
            <button className="pill-mic" onClick={toggleCapture} disabled={voiceState === "thinking"} aria-label={voiceState === "listening" ? "End capture and transcribe" : "Start local voice capture"}><Icon name={voiceState === "listening" ? "check" : "mic"} size={19}/></button>
          </div>
          <div className="stage-caption"><span className="caption-line"/><span>{stateLabel}</span><span className="caption-line"/></div>
          <div className="preview-disclaimer">A pause completes transcription. Review your prompt before any handoff; nothing is submitted automatically.</div>
        </div>

        {isTauri() && <div className="speech-model-panel">
          <div className="speech-model-copy">
            <span className="speech-model-kicker">PRIVATE VOICE ENGINE</span>
            <strong>{speechModel.installed ? "Offline voice model ready" : "Enable offline voice input"}</strong>
            <small>{speechModel.installed ? "Multilingual · local transcription · no audio upload" : "One-time 78 MB download · multilingual · audio stays on this device"}</small>
          </div>
          {modelProgress !== null ? <div className="model-progress-wrap"><div className="model-progress-track"><i style={{ width: modelProgress + "%" }}/></div><small>{modelProgress}% downloaded</small></div> :
            speechModel.installed ? <span className="model-ready"><Icon name="check" size={14}/> READY</span> :
            <button className="model-download-button" onClick={downloadVoiceModel} disabled={isDownloadingModel}>Download model</button>}
        </div>}
        <div className="input-panel">
          <div className="input-panel-top"><label htmlFor="idea">OR TYPE YOUR IDEA</label><span>PLAIN LANGUAGE WORKS BEST</span></div>
          <textarea id="idea" value={draft} onChange={(event) => { draftRef.current = event.target.value; setDraft(event.target.value); preparedPromptRef.current = null; setPreparedPrompt(null); setPromptReviewConfirmed(false); promptReviewConfirmedRef.current = false; }} placeholder="e.g. Make the dashboard easier to use on mobile, and keep the existing layout..." rows={3}/>
          <div className="input-panel-bottom"><span><Icon name="shield" size={14}/> Your original wording is preserved</span><button className="secondary-button" onClick={prepareDraft} disabled={!draft.trim()}>Prepare prompt <Icon name="arrow" size={15}/></button></div>
        </div>
        {preparedPrompt && <section className="input-panel prompt-review" aria-live="polite">
          <div className="input-panel-top"><label>SPECORS PROMPT REVIEW</label><span>{preparedPrompt.fidelity.representedRequirementCount}/{preparedPrompt.fidelity.sourceRequirementCount} REQUIREMENTS MAPPED</span></div>
          {preparedPrompt.analysis.clarifications.length > 0 ? <div className="clarification-list">
            <strong>One detail needs your attention</strong>
            {preparedPrompt.analysis.clarifications.map((item) => <p key={item.id}>{item.message}</p>)}
            <small>Answer only the question below; you do not need to rewrite or repeat your original request.</small>
            <textarea className="prepared-prompt prepared-prompt-editor" aria-label="Answer the clarification" placeholder="Add only the missing detail..." rows={2} value={clarificationAnswer} onChange={(event) => setClarificationAnswer(event.target.value)} />
            <div className="input-panel-bottom"><span>Your original request stays intact.</span><button className="secondary-button" onClick={applyClarificationAnswer} disabled={!clarificationAnswer.trim()}>Apply answer <Icon name="arrow" size={15}/></button></div>
          </div> : <textarea
            className="prepared-prompt prepared-prompt-editor"
            aria-label="Edit prepared prompt"
            value={preparedPrompt.prompt}
            rows={10}
            onChange={(event) => {
              const updated = { ...preparedPrompt, prompt: event.target.value };
              preparedPromptRef.current = updated;
              setPreparedPrompt(updated);
              setPromptReviewConfirmed(false);
              promptReviewConfirmedRef.current = false;
            }}
          />}
          {preparedPrompt.analysis.clarifications.length === 0 && preparedPrompt.analysis.isActionable && preparedPrompt.fidelity.passed && <label className="prompt-review-confirm">
            <input type="checkbox" checked={promptReviewConfirmed} onChange={(event) => { promptReviewConfirmedRef.current = event.target.checked; setPromptReviewConfirmed(event.target.checked); }} />
            <span>I reviewed this prompt and confirm it still reflects my original request, including its constraints and exclusions.</span>
          </label>}
          <div className="input-panel-bottom">
            <span><Icon name="shield" size={14}/> Nothing is transferred until you confirm and approve.</span>
            <div className="prompt-review-actions">
              <button className="secondary-button" onClick={copyRequest} disabled={!promptReviewConfirmed || !preparedPrompt.analysis.isActionable || !preparedPrompt.fidelity.passed || preparedPrompt.analysis.clarifications.length > 0}>Copy prepared prompt <Icon name="arrow" size={15}/></button>
              <button className="primary-button" onClick={askForApproval} disabled={!promptReviewConfirmed || !preparedPrompt.analysis.isActionable || !preparedPrompt.fidelity.passed || preparedPrompt.analysis.clarifications.length > 0}>Continue to handoff approval <Icon name="arrow" size={15}/></button>
            </div>
          </div>
        </section>}
        <div className="home-footer"><span><i/> {notice}</span><button onClick={() => setShowSettings(true)}>Preferences <Icon name="chevron" size={13}/></button></div>
      </section>}

      {showSettings && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}>
        <section ref={settingsDialogRef} className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div className="modal-heading"><div><div className="setup-kicker">YOUR WORKSPACE</div><h2 id="settings-title">Preferences</h2></div><button className="icon-button" aria-label="Close preferences" onClick={() => setShowSettings(false)}><Icon name="close"/></button></div>
          <label className="setting-label" htmlFor="preferred-app">Preferred coding app</label>
          <select id="preferred-app" value={destination} onChange={(event) => setDestination(event.target.value as Destination)}>{destinations.map((d) => <option key={d.name}>{d.name}</option>)}</select>
          <label className="setting-row"><span><b>SPECORS voice feedback</b><small>Use SPECORS speech feedback. The dedicated offline George voice is preferred when installed.</small></span><input type="checkbox" checked={voiceFeedbackEnabled} onChange={(event) => { const enabled = event.target.checked; setVoiceFeedbackEnabled(enabled); localStorage.setItem("specors-voice-feedback", enabled ? "on" : "off"); if (!enabled) { voiceDirectorRef.current.cancelPending(); stopVoicePlayback(); } }} /></label>
          <div className="voice-controls">
            <div className="setting-row"><span><b>Dedicated SPECORS voice</b><small>{voiceEngine.installed ? "Kokoro offline engine · George · generated on this device" : "Native Kokoro engine is wired in; its model assets are not installed yet."}</small></span><span className={voiceEngine.installed ? "setting-state setting-state-active" : "setting-state"}>{voiceEngine.installed ? "READY" : "NOT INSTALLED"}</span></div>
            {!voiceEngine.installed && <div className="wake-model-install"><span>One-time official model download · approximately 320 MB · verified before activation</span><button className="model-download-button" onClick={installDedicatedVoiceModel} disabled={isInstallingVoiceModel}>{isInstallingVoiceModel ? "Installing…" : "Install George voice"}</button></div>}
            {voiceInstallProgress && <div className="model-progress-wrap"><div className="model-progress-track"><i style={{ width: voiceInstallProgress.percent + "%" }}/></div><small>{voiceInstallProgress.message} · {voiceInstallProgress.percent}%</small></div>}
            <small className="semantic-note">Model assets stay in app data / {voiceEngine.modelDirectory}. Speech is generated on this device; the model download is the only network step.</small>
            <label className="setting-label" htmlFor="specors-voice-select">Fallback system voice</label>
            <select id="specors-voice-select" value={selectedVoiceURI} onChange={(event) => setSelectedVoiceURI(event.target.value)}>
              <option value="">Automatic · prefer local British English</option>
              {availableVoices.filter((voice) => voice.localService).map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}
            </select>
            <small className="semantic-note">Only voices installed on this device are listed. The preferred George voice is selected automatically when the operating system provides a matching local voice.</small>
            <label className="voice-range-label" htmlFor="specors-voice-rate"><span>Speaking speed</span><output>{voiceRate.toFixed(2)}×</output></label>
            <input id="specors-voice-rate" type="range" min="0.75" max="1.2" step="0.05" value={voiceRate} onChange={(event) => setVoiceRate(Number(event.target.value))} />
            <label className="voice-range-label" htmlFor="specors-voice-pitch"><span>Voice pitch</span><output>{voicePitch.toFixed(2)}</output></label>
            <input id="specors-voice-pitch" type="range" min="0.7" max="1.2" step="0.05" value={voicePitch} onChange={(event) => setVoicePitch(Number(event.target.value))} />
            <small className="semantic-note">Pitch control applies to the fallback system voice. Kokoro George uses the voice characteristics learned by its model.</small>
            <label className="voice-range-label" htmlFor="specors-voice-volume"><span>Voice volume</span><output>{Math.round(voiceVolume * 100)}%</output></label>
            <input id="specors-voice-volume" type="range" min="0" max="1" step="0.05" value={voiceVolume} onChange={(event) => setVoiceVolume(Number(event.target.value))} />
            <button className="model-download-button voice-test-button" onClick={() => speakCue({ type: "preview" })} disabled={!voiceFeedbackEnabled || (!voiceEngine.installed && !availableVoices.some((voice) => voice.localService))}>Test voice</button>
          </div>
          <div className="setting-row"><span><b>Activation shortcut</b><small>Ctrl / Cmd + Shift + Space</small></span><span className="setting-state">Configured in foundation</span></div>
          <div className="setting-row"><span><b>Voice capture</b><small>Shortcut starts local capture; a pause completes transcription and prepares a candidate prompt for review.</small></span><span className="setting-state">ACTIVE</span></div>
          <div className="wake-phrase-settings">
            <div className="setting-row"><span><b>Hey Spec wake phrase</b><small>Optional local standby. While armed, the microphone remains active and short audio frames are processed on this device only. No standby audio is saved or transcribed.</small></span><span className={wakePhraseStatus === "armed" ? "setting-state setting-state-active" : "setting-state"}>{wakePhraseStatus === "armed" ? "ARMED" : wakePhraseStatus === "starting" ? "STARTING" : wakePhraseStatus === "error" ? "ERROR" : "OFF"}</span></div>
            {!wakePhraseModel.installed ? <div className="wake-model-install"><span>English keyword model · one-time 17 MB download</span><button className="model-download-button" onClick={downloadWakePhraseModel} disabled={isDownloadingWakeModel}>{isDownloadingWakeModel ? "Installing…" : "Install wake model"}</button></div> :
              <label className="setting-row"><span><b>Enable standby listening</b><small>Say “Hey Spec” to open the overlay. Wake detection is not approval to insert or send anything.</small></span><input type="checkbox" checked={wakePhraseEnabled} onChange={(event) => { void setWakePhrasePreference(event.target.checked); }} /></label>}
            <small className="semantic-note">Model: sherpa-onnx English GigaSpeech Zipformer KWS. Standby is disabled by default. You can switch it off here at any time; dismissing a session returns to standby only while this setting remains enabled.</small>
          </div>
          <div className="semantic-settings">
            <label className="setting-row"><span><b>Local semantic refinement</b><small>Uses your local model server only. Source traceability remains the handoff gate.</small></span><input type="checkbox" checked={semanticEnabled} onChange={(event) => { const enabled = event.target.checked; setSemanticEnabled(enabled); localStorage.setItem("specors-semantic-enabled", enabled ? "on" : "off"); }} /></label>
            <label className="setting-label" htmlFor="semantic-url">Local model server</label>
            <input id="semantic-url" className="semantic-input" value={semanticUrl} onChange={(event) => { setSemanticUrl(event.target.value); localStorage.setItem("specors-local-model-url", event.target.value); setLocalModels([]); setModelDiscoveryMessage(""); }} placeholder="http://127.0.0.1:1234" />
            <button className="model-download-button semantic-discover-button" onClick={() => void discoverLocalModels()} disabled={isDiscoveringModels}>{isDiscoveringModels ? "Discovering…" : "Discover local models"}</button>
            <label className="setting-label" htmlFor="engineer-model">Engineering model</label>
            <select id="engineer-model" className="semantic-input" value={engineerModel} onChange={(event) => { setEngineerModel(event.target.value); localStorage.setItem("specors-engineer-model", event.target.value); }}>
              <option value="">Select a local model</option>
              {engineerModel && !localModels.includes(engineerModel) && <option value={engineerModel}>{engineerModel} · saved</option>}
              {localModels.map((model) => <option key={model} value={model}>{model}</option>)}
            </select>
            <label className="setting-label" htmlFor="verifier-model">Independent verifier model</label>
            <select id="verifier-model" className="semantic-input" value={verifierModel} onChange={(event) => { setVerifierModel(event.target.value); localStorage.setItem("specors-verifier-model", event.target.value); }}>
              <option value="">Select a different local model</option>
              {verifierModel && !localModels.includes(verifierModel) && <option value={verifierModel}>{verifierModel} · saved</option>}
              {localModels.map((model) => <option key={model} value={model} disabled={model === engineerModel}>{model}</option>)}
            </select>
            {modelDiscoveryMessage && <small className="semantic-note" role="status">{modelDiscoveryMessage}</small>}
            <small className="semantic-note">Only loopback HTTP endpoints are accepted. SPECORS does not download models or send prompts to a cloud provider. If refinement is unavailable or verification is uncertain, it keeps the source-grounded prompt and reports the fallback.</small>
          </div>
          <button className="primary-button modal-done" onClick={() => setShowSettings(false)}>Done <Icon name="check" size={16}/></button>
        </section>
      </div>}

      <footer className="global-footer"><span>SPECORS <b>·</b> VOICE-TO-PROMPT COMPANION</span><span>BUILT AROUND YOUR INTENTION</span></footer>
    </main>
  );
}