import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { preparePrompt, type PreparedPrompt } from "./intelligence/engine";
import { MicrophoneCapture } from "./speech/capture";
import { classifyApprovalResponse, stripApprovalControlPhrase } from "./speech/approval";
import { generateLocalRefinementSuggestion, type LocalRefinementSuggestion } from "./intelligence/local-model";

type Screen = "welcome" | "setup" | "home";
type VoiceState = "idle" | "listening" | "thinking" | "confirming" | "review";
type Destination = "Cursor" | "VS Code" | "Windsurf" | "Other";
type SpeechModelStatus = { installed: boolean; sizeBytes: number | null };
type SemanticModelStatus = { installed: boolean; sizeBytes: number | null; modelPath: string };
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
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [notice, setNotice] = useState("Your words stay yours. Nothing is inserted without your approval.");
  const [showSettings, setShowSettings] = useState(false);
  const [voiceFeedbackEnabled, setVoiceFeedbackEnabled] = useState(() => localStorage.getItem("specors-voice-feedback") !== "off");
  const [speechModel, setSpeechModel] = useState<SpeechModelStatus>({ installed: false, sizeBytes: null });
  const [semanticModel, setSemanticModel] = useState<SemanticModelStatus>({ installed: false, sizeBytes: null, modelPath: "" });
  const [semanticModelProgress, setSemanticModelProgress] = useState<number | null>(null);
  const [isDownloadingSemanticModel, setIsDownloadingSemanticModel] = useState(false);
  const [isRefiningLocally, setIsRefiningLocally] = useState(false);
  const [refinementSuggestion, setRefinementSuggestion] = useState<LocalRefinementSuggestion | null>(null);
  const [selectedRefinement, setSelectedRefinement] = useState<LocalRefinementSuggestion | null>(null);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  const [activeTarget, setActiveTarget] = useState<TargetSnapshot | null>(null);
  const activeTargetRef = useRef<TargetSnapshot | null>(null);
  const preparedPromptRef = useRef<PreparedPrompt | null>(null);
  const captureRef = useRef<MicrophoneCapture | null>(null);
  const sessionGenerationRef = useRef(0);
  const transcriptionChainRef = useRef<Promise<void>>(Promise.resolve());
  const speechModelRef = useRef(speechModel);
  const semanticModelRef = useRef(semanticModel);
  const selectedRefinementRef = useRef<LocalRefinementSuggestion | null>(null);
  const voiceStateRef = useRef(voiceState);
  const captureModeRef = useRef<"request" | "approval">("request");

  useEffect(() => { speechModelRef.current = speechModel; }, [speechModel]);
  useEffect(() => { semanticModelRef.current = semanticModel; }, [semanticModel]);
  useEffect(() => { selectedRefinementRef.current = selectedRefinement; }, [selectedRefinement]);
  useEffect(() => { voiceStateRef.current = voiceState; }, [voiceState]);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { activeTargetRef.current = activeTarget; }, [activeTarget]);
  useEffect(() => { preparedPromptRef.current = preparedPrompt; }, [preparedPrompt]);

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
    let unlistenSemantic: (() => void) | undefined;
    let unlistenActivate: (() => void) | undefined;
    let unlistenDismiss: (() => void) | undefined;

    void listen<number>("semantic-model-progress", (event) => setSemanticModelProgress(event.payload))
      .then((stop) => { if (disposed) stop(); else unlistenSemantic = stop; })
      .catch(() => { if (!disposed) setNotice("Local prompt model progress is unavailable."); });
    void invoke<SemanticModelStatus>("semantic_model_status")
      .then((status) => { if (!disposed) setSemanticModel(status); })
      .catch(() => { if (!disposed) setNotice("Local prompt model status is unavailable."); });
    void listen<number>("speech-model-progress", (event) => setModelProgress(event.payload))
      .then((stop) => { if (disposed) stop(); else unlisten = stop; })
      .catch(() => { if (!disposed) setNotice("Model download progress is unavailable."); });
    void listen<TargetSnapshot | null>("specors-activate", (event) => {
      if (!disposed) {
        const sessionGeneration = ++sessionGenerationRef.current;
        activeTargetRef.current = event.payload;
        setActiveTarget(event.payload);
        setRefinementSuggestion(null);
        setSelectedRefinement(null);
        selectedRefinementRef.current = null;
        setScreen("home");
        window.setTimeout(() => {
          if (sessionGenerationRef.current === sessionGeneration) void startCapture();
        }, 120);
      }
    }).then((stop) => { if (disposed) stop(); else unlistenActivate = stop; })
      .catch(() => { if (!disposed) setNotice("Desktop activation events are unavailable."); });
    void listen("specors-dismiss", () => {
      if (disposed) return;
      sessionGenerationRef.current += 1;
      captureRef.current?.dispose();
      captureRef.current = null;
      window.speechSynthesis?.cancel();
      captureModeRef.current = "request";
      setRefinementSuggestion(null);
      setSelectedRefinement(null);
      selectedRefinementRef.current = null;
      voiceStateRef.current = "idle";
      setVoiceState("idle");
      setNotice("Session dismissed. Your draft is preserved.");
    }).then((stop) => { if (disposed) stop(); else unlistenDismiss = stop; })
      .catch(() => { if (!disposed) setNotice("Session dismissal event is unavailable."); });
    void invoke<SpeechModelStatus>("speech_model_status")
      .then((status) => { if (!disposed) setSpeechModel(status); })
      .catch(() => { if (!disposed) setNotice("Offline voice model status is unavailable."); });

    return () => {
      disposed = true;
      unlisten?.();
      unlistenSemantic?.();
      unlistenActivate?.();
      unlistenDismiss?.();
      captureRef.current?.dispose();
      captureRef.current = null;
    };
  }, []);

  const stateLabel = useMemo(() => ({
    idle: "Ready when you are",
    listening: "Listening locally · pauses never end your session",
    thinking: "Transcribing on this device",
    confirming: "Waiting for your permission to insert",
    review: "Transcript ready · review before preparing",
  }[voiceState]), [voiceState]);

  function speakStatus(message: string) {
    if (!voiceFeedbackEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const localVoice = voices.find((voice) => voice.localService && voice.lang.toLowerCase().startsWith(navigator.language.toLowerCase().split("-")[0]))
      ?? voices.find((voice) => voice.localService);
    if (!localVoice) return;
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.voice = localVoice;
    utterance.rate = 0.96;
    utterance.pitch = 0.92;
    utterance.volume = 0.85;
    window.speechSynthesis.speak(utterance);
  }

  function finishSetup() {
    localStorage.setItem("specors-onboarded", "yes");
    setScreen("home");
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
          const target = activeTargetRef.current;
          const prompt = preparedPromptRef.current;
          if (target && prompt && isTauri()) {
            try {
              await invoke("insert_approved_text", {
                snapshot: target,
                text: selectedRefinementRef.current?.prompt ?? prompt.prompt,
                approved: true,
              });
              setVoiceState("review");
              setNotice("Prompt typed into the previously focused window. SPECORS did not submit it; review it and press Send yourself.");
              speakStatus("Your prompt has been typed. Please review it in your coding app and press send when ready.");
            } catch (error) {
              setVoiceState("review");
              setNotice(typeof error === "string" ? error : error instanceof Error ? error.message : "Safe insertion could not be verified. Your prompt remains here; use Copy prepared prompt if you want the fallback.");
              speakStatus("I could not safely type into that window. Your prompt is still available in SPECORS.");
            }
          } else {
            setVoiceState("review");
            setNotice("No external target was captured. Copying the prepared prompt as the approved standalone handoff.");
            await copyRequest();
          }
        } else if (approval === "decline") {
          captureModeRef.current = "request";
          setRefinementSuggestion(null);
          setSelectedRefinement(null);
          selectedRefinementRef.current = null;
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
          setRefinementSuggestion(null);
          setSelectedRefinement(null);
          selectedRefinementRef.current = null;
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
      const result = preparePrompt(combinedDraft);
      preparedPromptRef.current = result;
      setPreparedPrompt(result);
      if (result.analysis.clarifications.length > 0 || !result.analysis.isActionable || !result.fidelity.passed) {
        setVoiceState("review");
        setNotice("I need you to review a clarification before I can ask to insert this prompt.");
        speakStatus("I need one clarification before this prompt is ready. Please review the overlay.");
      } else {
        if (semanticModelRef.current.installed) {
          setVoiceState("thinking");
          voiceStateRef.current = "thinking";
          setNotice("Preparing a wording suggestion with the local model. Your original request remains the source of truth.");
          try {
            const suggestion = await generateLocalRefinementSuggestion(result.analysis, semanticModelRef.current.modelPath);
            if (sessionGenerationRef.current !== sessionGeneration) return;
            setRefinementSuggestion(suggestion);
            setSelectedRefinement(suggestion);
            selectedRefinementRef.current = suggestion;
            setNotice("Local suggestion ready. Review it in SPECORS; I will only type it after your approval.");
          } catch (error) {
            if (sessionGenerationRef.current !== sessionGeneration) return;
            setSelectedRefinement(null);
            selectedRefinementRef.current = null;
            setNotice(error instanceof Error ? `${error.message} Using the source-faithful prompt instead.` : "Local refinement was unavailable. Using the source-faithful prompt instead.");
          }
        }
        if (sessionGenerationRef.current !== sessionGeneration) return;
        setVoiceState("confirming");
        voiceStateRef.current = "confirming";
        const target = activeTargetRef.current;
        const targetName = target?.appName || target?.appId || destination;
        setNotice(`Prompt prepared. Active target: ${targetName}. Review the wording and approve before native insertion.`);
        askForApproval();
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

  async function downloadSemanticModel() {
    if (isDownloadingSemanticModel) return;
    if (!isTauri()) {
      setNotice("The local prompt model is available in the installed desktop app.");
      return;
    }
    setIsDownloadingSemanticModel(true);
    setSemanticModelProgress(0);
    setNotice("Downloading the optional 1.28 GB local prompt model. This is a one-time download.");
    try {
      await invoke("download_semantic_model");
      const status = await invoke<SemanticModelStatus>("semantic_model_status");
      setSemanticModel(status);
      setSemanticModelProgress(null);
      setNotice("Local prompt model installed and SHA-256 verified. Prompt processing stays on this device.");
    } catch (error) {
      setSemanticModelProgress(null);
      setNotice(error instanceof Error ? error.message : typeof error === "string" ? error : "The local prompt model download failed. You can retry later.");
    } finally {
      setIsDownloadingSemanticModel(false);
    }
  }

  async function refineDraftLocally() {
    const prompt = preparedPromptRef.current;
    if (!prompt || !prompt.analysis.isActionable || !prompt.fidelity.passed) {
      setNotice("Prepare an actionable source request before refining it.");
      return;
    }
    if (!semanticModelRef.current.installed) {
      setNotice("Install the optional local prompt model before refining wording.");
      return;
    }
    setIsRefiningLocally(true);
    setRefinementSuggestion(null);
    setSelectedRefinement(null);
    selectedRefinementRef.current = null;
    setNotice("Loading the local model and preparing a wording-only suggestion…");
    try {
      const suggestion = await generateLocalRefinementSuggestion(prompt.analysis, semanticModelRef.current.modelPath);
      setRefinementSuggestion(suggestion);
      setSelectedRefinement(null);
      selectedRefinementRef.current = null;
      setNotice("Suggestion ready. Compare it with your original request before selecting it.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Local refinement failed. Your original wording is unchanged.");
    } finally {
      setIsRefiningLocally(false);
    }
  }

  function selectRefinementSuggestion() {
    if (!refinementSuggestion) return;
    selectedRefinementRef.current = refinementSuggestion;
    setSelectedRefinement(refinementSuggestion);
    setNotice("Suggested wording selected. Review the source and refined text before copying or handing it off.");
  }

  function useOriginalWording() {
    selectedRefinementRef.current = null;
    setSelectedRefinement(null);
    setNotice("The source-faithful wording is active. The local suggestion remains available for review.");
  }

  function discardRefinementSuggestion() {
    selectedRefinementRef.current = null;
    setSelectedRefinement(null);
    setRefinementSuggestion(null);
    setNotice("Local suggestion discarded. Your original wording is unchanged.");
  }

  async function startCapture() {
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
    const target = activeTargetRef.current;
    const targetName = target?.appName || target?.appId || destination;
    const reviewLead = selectedRefinementRef.current
      ? "I prepared a local wording suggestion. Please review it in the SPECORS window. "
      : "";
    const question = target
      ? `${reviewLead}May I type the prepared prompt into the currently focused window in ${targetName}? Make sure its prompt box is selected. I will not press send. Say yes, or say not yet to continue speaking.`
      : `${reviewLead}I could not identify an external target window. May I copy the prepared prompt instead? Say yes, or say not yet to continue speaking.`;
    if (!voiceFeedbackEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      captureModeRef.current = "approval";
      voiceStateRef.current = "confirming";
      void startCapture();
      return;
    }
    window.speechSynthesis.cancel();
    const localVoice = window.speechSynthesis.getVoices().find((voice) => voice.localService);
    if (!localVoice) {
      captureModeRef.current = "approval";
      voiceStateRef.current = "confirming";
      setNotice("Local speech output is unavailable. Listening for your spoken approval.");
      void startCapture();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(question);
    const sessionGeneration = sessionGenerationRef.current;
    let approvalCaptureStarted = false;
    const beginApprovalCapture = () => {
      if (approvalCaptureStarted || sessionGenerationRef.current !== sessionGeneration) return;
      approvalCaptureStarted = true;
      captureModeRef.current = "approval";
      voiceStateRef.current = "confirming";
      setVoiceState("confirming");
      void startCapture();
    };
    utterance.voice = localVoice;
    utterance.rate = 0.96;
    utterance.pitch = 0.92;
    utterance.onend = beginApprovalCapture;
    utterance.onerror = beginApprovalCapture;
    window.speechSynthesis.speak(utterance);
  }

  function toggleCapture() {
    if (voiceState === "listening" && captureRef.current) void stopCapture();
    else if (voiceState !== "thinking") void startCapture();
  }

  function prepareDraft() {
    if (!draft.trim()) {
      setNotice("Write a request first, then prepare it.");
      return;
    }
    const result = preparePrompt(draft);
    preparedPromptRef.current = result;
    setPreparedPrompt(result);
    setRefinementSuggestion(null);
    setSelectedRefinement(null);
    selectedRefinementRef.current = null;
    const needsClarification = result.analysis.clarifications.length > 0;
    setNotice(needsClarification ? "A clarification is needed before this request is ready." : "Review the structured prompt below. Nothing is transferred automatically.");
    speakStatus(needsClarification ? "One detail needs your attention. Please review the clarification." : "Your prompt is ready for review.");
  }

  async function copyRequest() {
    const prompt = preparedPromptRef.current;
    if (!prompt || !prompt.fidelity.passed || !prompt.analysis.isActionable) {
      setNotice("Prepare a clear request and resolve its clarifications before copying.");
      return;
    }
    try {
      const textToCopy = selectedRefinementRef.current?.prompt ?? prompt.prompt;
      if (isTauri()) await writeText(textToCopy);
      else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(textToCopy);
      else throw new Error("Clipboard unavailable");
      setNotice("Prepared prompt copied. Review it in your coding app before submitting.");
      speakStatus("Your prompt has been copied. Paste it into your coding app, review it, then press send when ready.");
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
          <div className="preview-disclaimer">Offline transcription · a short pause asks for approval; it never submits</div>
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
        {isTauri() && <div className="speech-model-panel semantic-model-panel">
          <div className="speech-model-copy">
            <span className="speech-model-kicker">LOCAL PROMPT ENGINE</span>
            <strong>{semanticModel.installed ? "Local wording model ready" : "Optional local prompt refinement"}</strong>
            <small>{semanticModel.installed ? "Qwen3 · offline inference · source-grounded suggestions" : "One-time 1.28 GB download · Qwen3 1.7B · all prompt processing stays on this device"}</small>
          </div>
          {semanticModelProgress !== null ? <div className="model-progress-wrap"><div className="model-progress-track"><i style={{ width: semanticModelProgress + "%" }}/></div><small>{semanticModelProgress}% downloaded</small></div> :
            semanticModel.installed ? <span className="model-ready"><Icon name="check" size={14}/> READY</span> :
            <button className="model-download-button" onClick={downloadSemanticModel} disabled={isDownloadingSemanticModel}>Download model</button>}
        </div>}
        <div className="input-panel">
          <div className="input-panel-top"><label htmlFor="idea">OR TYPE YOUR IDEA</label><span>PLAIN LANGUAGE WORKS BEST</span></div>
          <textarea id="idea" value={draft} onChange={(event) => { draftRef.current = event.target.value; setDraft(event.target.value); preparedPromptRef.current = null; setPreparedPrompt(null); setRefinementSuggestion(null); setSelectedRefinement(null); selectedRefinementRef.current = null; }} placeholder="e.g. Make the dashboard easier to use on mobile, and keep the existing layout..." rows={3}/>
          <div className="input-panel-bottom"><span><Icon name="shield" size={14}/> Your original wording is preserved</span><button className="secondary-button" onClick={prepareDraft} disabled={!draft.trim()}>Prepare prompt <Icon name="arrow" size={15}/></button></div>
        </div>
        {preparedPrompt && <section className="input-panel prompt-review" aria-live="polite">
          <div className="input-panel-top"><label>SPECORS PROMPT REVIEW</label><span>{preparedPrompt.fidelity.representedRequirementCount}/{preparedPrompt.fidelity.sourceRequirementCount} REQUIREMENTS MAPPED</span></div>
          {preparedPrompt.analysis.clarifications.length > 0 ? <div className="clarification-list">
            <strong>One detail needs your attention</strong>
            {preparedPrompt.analysis.clarifications.map((item) => <p key={item.id}>{item.message}</p>)}
            <small>SPECORS will not guess or expand your request. Edit your wording above to resolve this before handoff.</small>
          </div> : <pre className="prepared-prompt">{preparedPrompt.prompt}</pre>}
          <div className="input-panel-bottom">
            <span><Icon name="shield" size={14}/> Source wording retained · local processing only</span>
            <button className="secondary-button" onClick={copyRequest} disabled={!preparedPrompt.analysis.isActionable || !preparedPrompt.fidelity.passed}>Copy prepared prompt <Icon name="arrow" size={15}/></button>
          </div>
          {semanticModel.installed && <div className="refinement-actions">
            <button className="secondary-button" onClick={refineDraftLocally} disabled={isRefiningLocally || preparedPrompt.analysis.clarifications.length > 0}>
              {isRefiningLocally ? "Refining locally…" : "Refine wording locally"}
            </button>
          </div>}
          {refinementSuggestion && <div className="refinement-suggestion">
            <div className="input-panel-top"><label>LOCAL MODEL SUGGESTION</label><span>REVIEW AGAINST SOURCE BEFORE USE</span></div>
            <pre className="prepared-prompt">{refinementSuggestion.prompt}</pre>
            <div className="input-panel-bottom">
              <span>{selectedRefinement ? "Current handoff wording · waiting for approval" : "Not selected · original wording remains active"}</span>
              <div className="refinement-choice-actions">
                {selectedRefinement
                  ? <button className="secondary-button" onClick={useOriginalWording}>Use original wording</button>
                  : <button className="secondary-button" onClick={selectRefinementSuggestion}>Use suggested wording</button>}
                <button className="text-button" onClick={discardRefinementSuggestion}>Discard suggestion</button>
              </div>
            </div>
          </div>}
        </section>}
        <div className="home-footer"><span><i/> {notice}</span><button onClick={() => setShowSettings(true)}>Preferences <Icon name="chevron" size={13}/></button></div>
      </section>}

      {showSettings && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}>
        <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div className="modal-heading"><div><div className="setup-kicker">YOUR WORKSPACE</div><h2 id="settings-title">Preferences</h2></div><button className="icon-button" aria-label="Close preferences" onClick={() => setShowSettings(false)}><Icon name="close"/></button></div>
          <label className="setting-label" htmlFor="preferred-app">Preferred coding app</label>
          <select id="preferred-app" value={destination} onChange={(event) => setDestination(event.target.value as Destination)}>{destinations.map((d) => <option key={d.name}>{d.name}</option>)}</select>
          <label className="setting-row"><span><b>SPECORS voice feedback</b><small>Use a locally installed system voice for short status updates.</small></span><input type="checkbox" checked={voiceFeedbackEnabled} onChange={(event) => { const enabled = event.target.checked; setVoiceFeedbackEnabled(enabled); localStorage.setItem("specors-voice-feedback", enabled ? "on" : "off"); if (!enabled) window.speechSynthesis?.cancel(); }} /></label>
          <div className="setting-row"><span><b>Activation shortcut</b><small>Ctrl / Cmd + Shift + Space</small></span><span className="setting-state">Configured in foundation</span></div>
          <div className="setting-row"><span><b>Voice capture</b><small>Shortcut starts local capture; pauses never end the session.</small></span><span className="setting-state">ACTIVE</span></div>
          <div className="setting-row"><span><b>Prompt engineering</b><small>Local model suggestions are optional and must be reviewed before handoff.</small></span><span className="setting-state">LOCAL</span></div>
          <button className="primary-button modal-done" onClick={() => setShowSettings(false)}>Done <Icon name="check" size={16}/></button>
        </section>
      </div>}

      <footer className="global-footer"><span>SPECORS <b>·</b> VOICE-TO-PROMPT COMPANION</span><span>BUILT AROUND YOUR INTENTION</span></footer>
    </main>
  );
}