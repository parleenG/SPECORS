import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  type PreparedPrompt,
  type VoiceEngineStatus,
  type SpeechModelStatus,
  type WakePhraseModelStatus,
  WakePhraseCapture,
  MicrophoneCapture,
} from "./intelligence/engine";

type VoiceCue = { type: "status" | "speak"; message: string };

class VoiceDirector {
  private pending: VoiceCue[] = [];
  private cooldown = 0;

  reset() {
    this.pending = [];
    this.cooldown = 0;
  }

  cancelPending() {
    this.pending = [];
  }

  enqueue(cue: VoiceCue, callback: (message: string) => Promise<void>) {
    if (this.cooldown > 0) return;
    this.pending.push(cue);
    this.cooldown = 1500;
    setTimeout(() => {
      this.cooldown = 0;
      if (this.pending.length > 0) {
        const pendingCue = this.pending.shift();
        if (pendingCue) callback(pendingCue.message);
      }
    }, this.cooldown);
  }
}

type Screen = "welcome" | "home";
type VoiceState = "idle" | "listening" | "thinking" | "confirming" | "review";
type Destination = "Cursor" | "VS Code" | "Windsurf" | "Other";

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "brand brand-compact" : "brand"}>
      <div className="brand-symbol"><span /></div>
      <div>
        <div className="brand-name">SPECORS</div>
        {!compact && <div className="brand-tag">SPEAK CLEAR. BUILD BETTER.</div>}
      </div>
    </div>
  );
}

function Waveform({ variant = "bars" }: { variant?: "bars" | "dots" }) {
  if (variant === "dots") {
    return (
      <div className="dot-wave" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} style={{ animationDelay: `${(i % 6) * 70}ms` }} />
        ))}
      </div>
    );
  }
  return (
    <div className="bar-wave" aria-hidden="true">
      {Array.from({ length: 27 }, (_, i) => (
        <i key={i} style={{ "--i": i } as CSSProperties} />
      ))}
    </div>
  );
}

function canStartWakePhraseStandby(params: {
  isDesktop: boolean;
  enabled: boolean;
  hasCapture: boolean;
  startInFlight: boolean;
  voiceIdle: boolean;
  hasVoiceCapture: boolean;
}): boolean {
  return (
    params.isDesktop &&
    params.enabled &&
    !params.hasCapture &&
    !params.startInFlight &&
    params.voiceIdle &&
    !params.hasVoiceCapture
  );
}

export default function App() {
  // ── Screens ────────────────────────────────────────────────────────────
  const [screen, setScreen] = useState<Screen>(() =>
    localStorage.getItem("specors-onboarded") === "yes" ? "home" : "welcome"
  );

  // ── Draft / input ──────────────────────────────────────────────────────
  const [draft, setDraft] = useState("");
  const draftRef = useRef(draft);

  // ── Prepared prompt + fidelity ─────────────────────────────────────────
  const _preparedPromptRef = useRef<PreparedPrompt | null>(null);

  // ── Voice system state ─────────────────────────────────────────────────
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const voiceStateRef = useRef(voiceState);
  voiceStateRef.current = voiceState;

  // ── Notices ────────────────────────────────────────────────────────────
  const [notice, setNotice] = useState(
    "Your words stay yours. Nothing is inserted without your approval."
  );

  // ── Settings ───────────────────────────────────────────────────────────
  const [showSettings, setShowSettings] = useState(false);

  // ── Voice feedback ─────────────────────────────────────────────────────
  const [voiceFeedbackEnabled, setVoiceFeedbackEnabled] = useState(
    localStorage.getItem("specors-voice-feedback") !== "off"
  );
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState(
    () => localStorage.getItem("specors-voice-uri") || ""
  );
  const [voiceRate, setVoiceRate] = useState(() => Number(localStorage.getItem("specors-voice-rate") || "0.96"));
  const [voicePitch, setVoicePitch] = useState(() => Number(localStorage.getItem("specors-voice-pitch") || "0.92"));
  const [voiceVolume, setVoiceVolume] = useState(() => Number(localStorage.getItem("specors-voice-volume") || "0.85"));
  const [speechModel, setSpeechModel] = useState<{ installed: boolean; sizeBytes: number | null }>({
    installed: false,
    sizeBytes: null,
  });
  const [voiceEngine, setVoiceEngine] = useState<{ installed: boolean; voiceId: string; speakerId: number; sampleRate: number; modelDirectory: string }>({
    installed: false,
    voiceId: "bm_george",
    speakerId: 9,
    sampleRate: 24000,
    modelDirectory: "models/kokoro-en-v0_19",
  });
  const [voiceInstallProgress, setVoiceInstallProgress] = useState<{ phase: string; percent: number; message: string } | null>(null);
  const [isInstallingVoiceModel, setIsInstallingVoiceModel] = useState(false);
  const [voiceInstallError, setVoiceInstallError] = useState<string | null>(null);
  const nativeVoiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeVoiceRequestRef = useRef(0);
  const speechFinishRef = useRef<(() => void) | null>(null);
  const voiceDirectorRef = useRef(new VoiceDirector());
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  const [wakePhraseEnabled, setWakePhraseEnabled] = useState(
    localStorage.getItem("specors-wake-phrase-enabled") === "on"
  );
  const [wakePhraseModel, setWakePhraseModel] = useState<{ installed: boolean; modelDirectory: string }>({
    installed: false,
    modelDirectory: "",
  });
  const [wakePhraseStatus, setWakePhraseStatus] = useState<"off" | "armed" | "starting" | "error">("off");
  const [isDownloadingWakeModel, setIsDownloadingWakeModel] = useState(false);
  const [semanticEnabled, setSemanticEnabled] = useState(
    localStorage.getItem("specors-semantic-enabled") === "on"
  );
  const [semanticUrl, setSemanticUrl] = useState(
    () => localStorage.getItem("specors-local-model-url") || "http://127.0.0.1:1234"
  );
  const [engineerModel, setEngineerModel] = useState(
    () => localStorage.getItem("specors-engineer-model") || ""
  );
  const [verifierModel, setVerifierModel] = useState(
    () => localStorage.getItem("specors-verifier-model") || ""
  );

  // ── Active target ──────────────────────────────────────────────────────
  const [activeTarget, setActiveTarget] = useState<
    { windowId: string | null; title: string; appId: string; appName: string | null; processId: number | null } | null
  >(null);
  const activeTargetRef = useRef<{ windowId: string | null; title: string; appId: string; appName: string | null; processId: number | null } | null>(null);
  const captureRef = useRef<MicrophoneCapture | null>(null);
  const wakeCaptureRef = useRef<WakePhraseCapture | null>(null);
  const wakeStartInFlightRef = useRef(false);
  const wakeStartGenerationRef = useRef(0);
  const wakePhraseEnabledRef = useRef(wakePhraseEnabled);
  const sessionGenerationRef = useRef(0);
  const transcriptionChainRef = useRef<Promise<void>>(Promise.resolve());
  const speechModelRef = useRef(speechModel);
  const voiceStateRef2 = useRef(voiceState);
  const captureModeRef = useRef<"request" | "approval">("request");

  // ── Effects ────────────────────────────────────────────────────────────
  useEffect(() => {
    speechModelRef.current = speechModel;
  }, [speechModel]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const refreshVoices = () => setAvailableVoices(window.speechSynthesis.getVoices());
    refreshVoices();
    window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", refreshVoices);
  }, []);

  useEffect(() => {
    localStorage.setItem("specors-voice-uri", selectedVoiceURI);
  }, [selectedVoiceURI]);

  useEffect(() => {
    localStorage.setItem("specors-voice-rate", String(voiceRate));
  }, [voiceRate]);

  useEffect(() => {
    localStorage.setItem("specors-voice-pitch", String(voicePitch));
  }, [voicePitch]);

  useEffect(() => {
    localStorage.setItem("specors-voice-volume", String(voiceVolume));
  }, [voiceVolume]);

  useEffect(() => {
    wakePhraseEnabledRef.current = wakePhraseEnabled;
  }, [wakePhraseEnabled]);

  useEffect(() => {
    voiceStateRef2.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    activeTargetRef.current = activeTarget;
  }, [activeTarget]);

  useEffect(() => {
    _preparedPromptRef.current = null;
  }, []);

  // ── Tauri event listeners ─────────────────────────────────────────────
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let unlistenActivate: (() => void) | undefined;
    let unlistenDismiss: (() => void) | undefined;
    let unlistenVoiceModel: (() => void) | undefined;

    void listen<VoiceModelProgress>("voice-model-install-progress", (event) => {
      if (!disposed) setVoiceInstallProgress(event.payload as any);
    })
      .then((stop) => {
        if (disposed) stop();
        else unlistenVoiceModel = stop;
      })
      .catch(() => {
        if (!disposed) setNotice("Dedicated voice installation progress is unavailable.");
      });

    void listen<number>("speech-model-progress", (event) => setModelProgress(event.payload as any))
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {
        if (!disposed) setNotice("Model download progress is unavailable.");
      });

    void listen<TargetSnapshot | null>("specors-activate", (event) => {
      if (!disposed) {
        voiceDirectorRef.current.reset();
        const sessionGeneration = ++sessionGenerationRef.current;
        activeTargetRef.current = event.payload as any;
        setActiveTarget(event.payload as any);
        setScreen("home");
        void stopWakePhraseStandby().finally(() => {
          window.setTimeout(() => {
            if (sessionGenerationRef.current === sessionGeneration) void startCapture();
          }, 120);
        });
      }
    })
      .then((stop) => {
        if (disposed) stop();
        else unlistenActivate = stop;
      })
      .catch(() => {
        if (!disposed) setNotice("Desktop activation events are unavailable.");
      });

    void listen("specors-dismiss", () => {
      if (disposed) return;
      sessionGenerationRef.current += 1;
      captureRef.current?.dispose();
      captureRef.current = null;
      voiceDirectorRef.current.cancelPending();
      stopVoicePlayback();
      captureModeRef.current = "request";
      voiceStateRef2.current = "idle";
      setVoiceState("idle");
      setNotice("Session dismissed. Your draft is preserved.");
      if (wakePhraseEnabledRef.current) window.setTimeout(() => void startWakePhraseStandby(), 500);
    })
      .then((stop) => {
        if (disposed) stop();
        else unlistenDismiss = stop;
      })
      .catch(() => {
        if (!disposed) setNotice("Session dismissal event is unavailable.");
      });

    void invoke<{ installed: boolean; voiceId: string; speakerId: number; sampleRate: number; modelDirectory: string }>("voice_engine_status")
      .then((status) => {
        if (!disposed) setVoiceEngine(status);
      })
      .catch(() => {
        if (!disposed) setNotice("Dedicated local voice status is unavailable.");
      });

    void invoke<{ installed: boolean; sizeBytes: number | null }>("speech_model_status")
      .then((status) => {
        if (!disposed) setSpeechModel(status);
      })
      .catch(() => {
        if (!disposed) setNotice("Offline voice model status is unavailable.");
      });

    void invoke<{ installed: boolean; modelDirectory: string }>("wake_phrase_model_status")
      .then((status) => {
        if (disposed) return;
        setWakePhraseModel(status);
        if (status.installed && wakePhraseEnabledRef.current) {
          window.setTimeout(() => {
            if (!disposed) void startWakePhraseStandby();
          }, 600);
        }
      })
      .catch(() => {
        if (!disposed) setWakePhraseStatus("error");
      });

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

  // ── Derived state ──────────────────────────────────────────────────────
  const stateLabel = useMemo(() => {
    const labels: Record<VoiceState, string> = {
      idle: "Ready when you are",
      listening: "Listening locally · pauses never end your session",
      thinking: "Transcribing on this device",
      confirming: "Waiting for your permission to insert",
      review: "Transcript ready · review before preparing",
    };
    return labels[voiceState];
  }, [voiceState]);

  function stopVoicePlayback() {
    nativeVoiceRequestRef.current += 1;
    window.speechSynthesis?.cancel();
    nativeVoiceAudioRef.current?.pause();
    nativeVoiceAudioRef.current = null;
    const finish = speechFinishRef.current;
    speechFinishRef.current = null;
    finish?.();
  }

  async function speakStatus(message: string): Promise<void> {
    if (!voiceFeedbackEnabled || typeof window === "undefined") return;
    stopVoicePlayback();
    const requestId = nativeVoiceRequestRef.current;

    return (async () => {
      if (isTauri() && voiceEngine.installed) {
        try {
          const speech = await invoke<SynthesizedSpeech>("synthesize_local_voice", {
            text: message,
            speed: voiceRate,
            speakerId: voiceEngine.speakerId,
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
          setNotice(
            typeof error === "string" ? error : "Dedicated voice playback failed; using the installed local system voice."
          );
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

  function speakCue(cue: VoiceCue): Promise<void> {
    return voiceDirectorRef.current.enqueue(cue, (message: string) => speakStatus(message));
  }

  // ── Setup ──────────────────────────────────────────────────────────────
  function finishSetup() {
    localStorage.setItem("specors-onboarded", "yes");
    setScreen("home");
  }

  // ── Voice model installation ───────────────────────────────────────────
  async function installDedicatedVoiceModel() {
    if (isInstallingVoiceModel || !isTauri()) {
      if (!isTauri()) setNotice("Dedicated voice installation is available in the desktop app.");
      return;
    }
    setIsInstallingVoiceModel(true);
    setVoiceInstallProgress({
      phase: "download",
      percent: 0,
      message: "Preparing the official Kokoro model download…",
    });
    setNotice("Installing the dedicated SPECORS voice. The one-time download is approximately 320 MB.");
    try {
      const status = await invoke<VoiceEngineStatus>("install_local_voice_model");
      setVoiceEngine(status);
      setVoiceInstallProgress({
        phase: "complete",
        percent: 100,
        message: "George is installed and ready for local speech.",
      });
      setNotice("Dedicated SPECORS voice installed. Speech generation will now run locally.");
    } catch (error) {
      setVoiceInstallProgress(null);
      setNotice(
        typeof error === "string" ? error : error instanceof Error ? error.message : "Dedicated voice installation failed. No incomplete model was activated."
      );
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
      setNotice(
        typeof error === "string" ? error : "The voice model download failed. You can retry when you are online."
      );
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
      setNotice(
        typeof error === "string" ? error : error instanceof Error ? error.message : "The wake phrase model could not be installed."
      );
    } finally {
      setIsDownloadingWakeModel(false);
    }
  }

  // ── Wake phrase standby ────────────────────────────────────────────────
  async function stopWakePhraseStandby() {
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
      voiceIdle: voiceStateRef2.current === "idle",
      hasVoiceCapture: Boolean(captureRef.current),
    }))
      return;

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
      if (startGeneration !== wakeStartGenerationRef.current || !wakePhraseEnabledRef.current || voiceStateRef2.current !== "idle" || captureRef.current) {
        await invoke("stop_wake_phrase_spotter").catch(() => undefined);
        return;
      }
      const capture = new WakePhraseCapture({
        onWakePhrase: () => {
          if (wakeCaptureRef.current === capture) wakeCaptureRef.current = null;
          setWakePhraseStatus("off");
          setNotice("Wake phrase detected. Opening SPECORS and starting your normal voice session.");
          void invoke("activate_from_wake_phrase").catch((error) => {
            setNotice(
              typeof error === "string" ? error : "Could not activate SPECORS from the wake phrase."
            );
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

  // ── Capture / transcript ───────────────────────────────────────────────
  async function stopCapture() {
    const capture = captureRef.current;
    if (!capture) return;
    const sessionGeneration = sessionGenerationRef.current;
    captureRef.current = null;
    setVoiceState("thinking");
    setNotice("Transcribing locally. Your recording is not uploaded.");
    try {
      const transcriptParts = await capture.stop();
      const transcript = transcriptParts.join(" ").trim();
      if (sessionGenerationRef.current !== sessionGeneration) return;
    } catch (error) {
      setNotice("Transcription failed locally. Your recording was not uploaded.");
    }
  }

  // ── Action handlers ────────────────────────────────────────────────────
  function startCapture() {
    setVoiceState("listening");
    // TODO: start microphone capture
  }

  function openSettings() {
    setShowSettings(true);
  }

  function changeDestination(_dest: Destination) {
    // Implementation pending
  }

  return (
    <div className="app">
      {/* Screens render based on state */}
      {screen === "welcome" && <WelcomeScreen setScreen={finishSetup} />}
      {screen === "home" && (
        <HomeScreen
          onStartCapture={startCapture}
          onOpenSettings={openSettings}
          onChangeDestination={changeDestination}
        />
      )}
    </div>
  );
}

// ── Welcome screen ────────────────────────────────────────────────────────
function WelcomeScreen({ setScreen }: { setScreen: () => void }) {
  return (
    <div className="welcome-screen">
      <h1>SPECORS</h1>
      <p>Your intent-preserving prompt engineering layer</p>
      <button onClick={setScreen} className="start-btn">
        Get Started
      </button>
    </div>
  );
}

// ── Home screen ───────────────────────────────────────────────────────────
function HomeScreen({ onStartCapture, onOpenSettings, onChangeDestination }: {
  onStartCapture: () => void;
  onOpenSettings: () => void;
  onChangeDestination: (dest: Destination) => void;
}) {
  return (
    <div className="home-screen">
      <Brand />
      <Waveform variant="bars" />
      <div className="home-content">
        <h2>SPECORS is ready</h2>
        <p>Activate with Ctrl+Shift+Space or say "Hey Spec"</p>
        <div className="home-actions">
          <button onClick={onStartCapture} className="capture-btn">
            Start Capture
          </button>
          <button onClick={onOpenSettings} className="settings-btn">
            Settings
          </button>
        </div>
      </div>
    </div>
  );
}